package tech.ghostchat.pipreader

import org.junit.Assert.assertEquals
import org.junit.Test

// Read aloud (docs/READ-ALOUD.md): what the app tells the page, the lock screen's page, and the voice's speed.
class SpeechJobTest {
    @Test fun eachSentenceTellsThePageWhereTheReadingIs() = assertEquals(
        """window.__pipSpeech && window.__pipSpeech({"id":"pip1","type":"sentence","index":3})""",
        SpeechEvents.script("pip1", "sentence", 3),
    )

    @Test fun anErrorSaysWhy() = assertEquals(
        """window.__pipSpeech && window.__pipSpeech({"id":"pip2","type":"error","message":"No voice"})""",
        SpeechEvents.script("pip2", "error", message = "No voice"),
    )

    @Test fun nothingFromThePageCanEndTheStringOrTheScript() =
        assertEquals("\"a\\\"b\\\\c\\u000ad\\u2028e\"", SpeechEvents.quote("a\"b\\c\nd e"))

    @Test fun theNotificationShowsThePageBeingRead() {
        val job = SpeechJob(listOf("One.", "Two."), listOf(3, 4), "en-US", 1.0, "Book.pdf", 0)
        assertEquals("Page 4", job.pageLabel(1))
        assertEquals("", job.pageLabel(7))
    }

    @Test fun anOddSpeedStaysInsideWhatTheVoiceTakes() {
        assertEquals(1.5f, SpeechJob.speechRate(1.5))
        assertEquals(4f, SpeechJob.speechRate(10.0))
        assertEquals(1f, SpeechJob.speechRate(Double.NaN))
    }
}
