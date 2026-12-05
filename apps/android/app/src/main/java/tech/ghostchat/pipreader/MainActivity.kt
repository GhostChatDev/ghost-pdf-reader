package tech.ghostchat.pipreader

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.util.Log
import android.view.ViewGroup
import android.widget.FrameLayout
import android.webkit.ConsoleMessage
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.File

// PipReader: the website's reader, served from inside the app (assets/web) at a real https address of its own, so the
// library (IndexedDB), settings and the PDF engine's worker work offline. What a web view doesn't do by itself is done
// here and in PageBridge: links to other sites (Ghost Chat for Ask AI) open in the browser, the file button opens the
// document picker, exports are saved in Downloads, and Print prints. Read aloud uses the phone's own voice (SpeechBridge,
// ReadAloudService).
class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private var picking: ValueCallback<Array<Uri>>? = null

    private val pick = registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        picking?.onReceiveValue(uris.toTypedArray())
        picking = null
    }

    // Read aloud: reading goes on either way; the answer only decides whether its notification shows.
    private var askedNotifications = false
    private val askNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}
    private val speechEvents: (String) -> Unit = { script -> web.evaluateJavascript(if (BuildConfig.DEBUG) debugSpeech(script) else script, null) }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val assets = WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = PenWebView(this).apply { // the S Pen's side button reaches the page as the pen's eraser end
            layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            setBackgroundColor(getColor(R.color.paper))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true // the library and settings
            settings.allowFileAccess = false // only the app's own assets, through the asset loader
            settings.allowContentAccess = false
            settings.mediaPlaybackRequiresUserGesture = true
        }
        val bridge = PageBridge(this, web)
        web.addJavascriptInterface(bridge, "PipReaderApp")
        // Print and downloads, asked of the app (PageBridge): only for the app's own page, before its scripts run.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(web, PageBridge.PAGE_SCRIPT, setOf(ORIGIN))
        }
        // Read aloud (window.PipReaderSpeech): the phone's own voice, which keeps reading with the screen locked.
        web.addJavascriptInterface(SpeechBridge(this), "PipReaderSpeech")
        ReadAloudService.events = speechEvents

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                assets.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (isOwn(request.url)) return false
                openOutside(request.url)
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) view.evaluateJavascript(PageBridge.PAGE_SCRIPT, null)
                if (BuildConfig.DEBUG) intent.getStringExtra("testFile")?.let { testFile(it) }
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            // The page's file button ("Choose files", "Add More", "Upload"): Android's document picker.
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                picking?.onReceiveValue(null)
                picking = callback
                val types = params.acceptTypes.filter { it.contains('/') }.ifEmpty { listOf("*/*") }
                return try {
                    pick.launch(types.toTypedArray())
                    true
                } catch (e: ActivityNotFoundException) {
                    picking = null
                    false
                }
            }

            override fun onConsoleMessage(message: ConsoleMessage): Boolean {
                if (BuildConfig.DEBUG) Log.d("PipReaderPage", "${message.messageLevel()}: ${message.message()} (${message.sourceId()}:${message.lineNumber()})")
                return true
            }
        }

        // Edge to edge (Android 15+): the reader keeps clear of the status and navigation bars. On a frame around the
        // web view: a web view ignores its own padding, and the page's header went under the clock and battery.
        val root = FrameLayout(this).apply {
            setBackgroundColor(getColor(R.color.paper))
            addView(web)
        }
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else finish()
            }
        })

        setContentView(root)
        if (savedInstanceState != null) web.restoreState(savedInstanceState) else web.loadUrl(START)
    }

    // Back in front: the page hears where the reading is (its scripts may have been paused meanwhile).
    override fun onResume() {
        super.onResume()
        ReadAloudService.catchUp().forEach(speechEvents)
    }

    override fun onDestroy() {
        if (ReadAloudService.events === speechEvents) ReadAloudService.events = null
        if (isFinishing) ReadAloudService.stop() // the page that asked for the reading is gone
        super.onDestroy()
    }

    // Reading starts: on Android 13 and later, PipReader asks once whether it may show its notification.
    fun readingStarts() {
        if (Build.VERSION.SDK_INT >= 33 && !askedNotifications && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            askedNotifications = true
            askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    fun showsOwnPage(): Boolean = web.url?.let { isOwn(Uri.parse(it)) } ?: false

    // Development: each read-aloud event in the log ("PipReaderSpeech") and, a moment later, the bar's sentence
    // ("PipReaderPage"). Never in a release build.
    private fun debugSpeech(script: String): String {
        Log.d("PipReaderSpeech", script)
        return "$script;setTimeout(function(){var b=document.querySelector('.read-aloud-now');console.log('read aloud bar: '+(b?b.textContent:'none'))},300)"
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    private fun openOutside(url: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, url))
        } catch (e: ActivityNotFoundException) {
            Log.w("PipReader", "no app opens $url")
        }
    }

    // Development only: `adb shell am start -n tech.ghostchat.pipreader/.MainActivity --es testFile <name in the app's
    // files folder>` hands that file to the page's own file button, as a pick would, to check the PDF engine and the
    // library on an emulator without driving the document picker. Never in a release build.
    private fun testFile(name: String) {
        val file = File(filesDir, name)
        if (!file.isFile) { Log.d("PipReaderPage", "test file not found: ${file.path}"); return }
        val b64 = Base64.encodeToString(file.readBytes(), Base64.NO_WRAP)
        val js = """
            (function(){var b=atob('$b64'),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);
            var f=new File([u],${org.json.JSONObject.quote(file.name)},{type:'application/pdf'});var n=0;
            (function go(){var el=document.querySelector('input[type=file]');if(!el){var gs=Array.prototype.find.call(document.querySelectorAll('button'),function(x){return /Get Started/.test(x.textContent)});if(gs)gs.click();if(n++<50)setTimeout(go,200);return}
            var dt=new DataTransfer();dt.items.add(f);el.files=dt.files;el.dispatchEvent(new Event('change',{bubbles:true}));console.log('test file handed to the file button: '+f.name)})()})()
        """.trimIndent()
        web.evaluateJavascript(js, null)
        intent.removeExtra("testFile")
    }

    companion object {
        const val HOST = "appassets.androidplatform.net"
        const val ORIGIN = "https://$HOST"
        const val START = "$ORIGIN/web/index.html"
        fun isOwn(url: Uri): Boolean = url.scheme == "https" && url.host == HOST || url.scheme == "blob" || url.scheme == "data"
    }
}
