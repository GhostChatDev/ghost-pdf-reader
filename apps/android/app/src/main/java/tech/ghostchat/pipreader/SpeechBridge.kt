package tech.ghostchat.pipreader

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface

// What the page calls for read aloud (window.PipReaderSpeech, docs/READ-ALOUD.md). The calls come on a web view thread;
// the reading is ReadAloudService's, on the main thread, and only while the web view shows PipReader's own page.
class SpeechBridge(private val activity: MainActivity) {
    private val main = Handler(Looper.getMainLooper())

    private fun onMain(work: () -> Unit) {
        main.post { if (activity.showsOwnPage()) work() }
    }

    @JavascriptInterface
    fun speak(id: String, job: String) {
        val parsed = SpeechJob.parse(job)
        onMain {
            if (parsed == null) {
                ReadAloudService.failed(id, "There was nothing to read.")
            } else {
                activity.readingStarts()
                ReadAloudService.speak(activity, id, parsed)
            }
        }
    }

    @JavascriptInterface fun pause() = onMain { ReadAloudService.pause() }

    @JavascriptInterface fun resume() = onMain { ReadAloudService.resume(activity) }

    @JavascriptInterface fun stop() = onMain { ReadAloudService.stop() }

    @JavascriptInterface fun rate(value: Double) = onMain { ReadAloudService.rate(value) }
}
