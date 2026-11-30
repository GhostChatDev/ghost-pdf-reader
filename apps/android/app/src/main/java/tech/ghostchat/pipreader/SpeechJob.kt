package tech.ghostchat.pipreader

import org.json.JSONException
import org.json.JSONObject

// A reading the page hands the app (docs/READ-ALOUD.md): the sentences, the page of each, the document's language, the
// speed (1 is normal), the document's name and the sentence to start from.
data class SpeechJob(val sentences: List<String>, val pages: List<Int>, val lang: String, val rate: Double, val title: String, val start: Int) {
    fun pageLabel(index: Int): String = pages.getOrNull(index)?.let { "Page $it" } ?: ""

    companion object {
        fun parse(json: String): SpeechJob? = try {
            val o = JSONObject(json)
            val s = o.getJSONArray("sentences")
            val p = o.optJSONArray("pages")
            val sentences = List(s.length()) { s.getString(it) }
            if (sentences.isEmpty()) null else SpeechJob(
                sentences, List(p?.length() ?: 0) { p!!.optInt(it) }, o.optString("lang", "en-US"), o.optDouble("rate", 1.0),
                o.optString("title", "PipReader"), o.optInt("start", 0).coerceIn(0, sentences.size - 1),
            )
        } catch (e: JSONException) {
            null
        }

        // 1 is the voice's normal speed (TextToSpeech.setSpeechRate), kept to what it takes well.
        fun speechRate(value: Double): Float = (if (value.isFinite()) value else 1.0).coerceIn(0.25, 4.0).toFloat()
    }
}

// What the app tells the page: a script for evaluateJavascript, window.__pipSpeech({ id, type, index?, message? }).
object SpeechEvents {
    fun script(id: String, type: String, index: Int? = null, message: String? = null): String {
        val fields = mutableListOf("\"id\":${quote(id)}", "\"type\":${quote(type)}")
        if (index != null) fields += "\"index\":$index"
        if (message != null) fields += "\"message\":${quote(message)}"
        return "window.__pipSpeech && window.__pipSpeech({${fields.joinToString(",")}})"
    }

    // A JSON string: no quote, backslash or line break (U+2028 and U+2029 included) can end it or the script.
    fun quote(s: String): String = buildString {
        append('"')
        for (c in s) when {
            c == '"' -> append("\\\"")
            c == '\\' -> append("\\\\")
            c < ' ' || c == ' ' || c == ' ' -> append("\\u%04x".format(c.code))
            else -> append(c)
        }
        append('"')
    }
}
