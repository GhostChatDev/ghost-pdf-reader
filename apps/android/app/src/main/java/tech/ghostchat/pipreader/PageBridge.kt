package tech.ghostchat.pipreader

import android.content.ContentValues
import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast

// What the page asks of the app (window.PipReaderApp), for things a web view can't do: save an export ("Save notes",
// a marked page, a flattened PDF) in Downloads, and print. Only PipReader's own page gets the script that calls it.
class PageBridge(private val context: Context, private val web: WebView) {

    @JavascriptInterface
    fun save(name: String, mime: String, base64: String) {
        val bytes = try { Base64.decode(base64, Base64.DEFAULT) } catch (e: IllegalArgumentException) { return failed("the file was damaged on the way") }
        web.post {
            try {
                val saved = saveToDownloads(FileNames.clean(name), mime.ifBlank { "application/octet-stream" }, bytes)
                Toast.makeText(context, "Saved $saved in Downloads", Toast.LENGTH_SHORT).show()
            } catch (e: Exception) {
                failed(e.message ?: "couldn't write the file")
            }
        }
    }

    @JavascriptInterface
    fun failed(why: String) {
        web.post { Toast.makeText(context, "Not saved: $why", Toast.LENGTH_LONG).show() }
    }

    @JavascriptInterface
    fun print() {
        web.post {
            val printer = context.getSystemService(Context.PRINT_SERVICE) as PrintManager
            printer.print("PipReader", web.createPrintDocumentAdapter("PipReader"), PrintAttributes.Builder().build())
        }
    }

    // In the phone's Downloads folder under the page's own file name, never over an existing file ("notes 2.md").
    private fun saveToDownloads(wanted: String, mime: String, bytes: ByteArray): String {
        val resolver = context.contentResolver
        val collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI
        val name = FileNames.unique(wanted) { candidate ->
            resolver.query(collection, arrayOf(MediaStore.MediaColumns._ID), "${MediaStore.MediaColumns.DISPLAY_NAME}=?", arrayOf(candidate), null)
                ?.use { it.count > 0 } ?: false
        }
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, mime)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val uri = resolver.insert(collection, values) ?: error("couldn't create the file")
        resolver.openOutputStream(uri)?.use { it.write(bytes) } ?: error("couldn't write the file")
        values.clear()
        values.put(MediaStore.MediaColumns.IS_PENDING, 0)
        resolver.update(uri, values, null, null)
        return name
    }

    companion object {
        // Before the page's own scripts: Print asks the app, and a download link to a file in memory (blob:, data:) is
        // read and handed to save() instead of being navigated to (a web view can't download those by itself).
        val PAGE_SCRIPT = """
            (function(){
              if (window.__pipReaderApp) return; window.__pipReaderApp = true;
              window.print = function(){ PipReaderApp.print(); };
              function handOver(a){
                var name = a.download || 'PipReader export', href = a.href;
                fetch(href).then(function(r){ return r.blob(); }).then(function(b){
                  return new Promise(function(done){ var fr = new FileReader(); fr.onload = function(){ done([b.type, String(fr.result)]); }; fr.readAsDataURL(b); });
                }).then(function(x){ PipReaderApp.save(name, x[0], x[1].substring(x[1].indexOf(',') + 1)); })
                  .catch(function(e){ PipReaderApp.failed(String(e && e.message || e)); });
              }
              function isFileLink(a){ return a && a.hasAttribute && a.hasAttribute('download') && /^(blob|data):/.test(a.href); }
              var click = HTMLAnchorElement.prototype.click;
              HTMLAnchorElement.prototype.click = function(){ if (isFileLink(this)) return handOver(this); return click.apply(this, arguments); };
              document.addEventListener('click', function(e){ var a = e.target && e.target.closest ? e.target.closest('a') : null; if (isFileLink(a)) { e.preventDefault(); handOver(a); } }, true);
            })();
        """.trimIndent()
    }
}

// File names from the page: no folders, nothing empty, and a free one when the name is taken.
object FileNames {
    fun clean(name: String): String = name.replace(Regex("[\\\\/:*?\"<>|\\u0000-\\u001f]"), "-").trim().ifEmpty { "PipReader export" }.take(120)

    fun unique(wanted: String, taken: (String) -> Boolean): String {
        if (!taken(wanted)) return wanted
        val dot = wanted.lastIndexOf('.').takeIf { it > 0 }
        val base = dot?.let { wanted.substring(0, it) } ?: wanted
        val ext = dot?.let { wanted.substring(it) } ?: ""
        var n = 2
        while (taken("$base $n$ext")) n++
        return "$base $n$ext"
    }
}
