package tech.ghostchat.pipreader

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

// Read aloud with the phone's own voice (docs/READ-ALOUD.md). The page hands over its whole queue of sentences and this
// foreground service reads it by itself, so reading goes on with the screen locked or PipReader in the background. Its
// media notification (and the lock screen) shows the document and its page, with pause, play, a sentence back or on,
// and stop. The page hears each sentence through window.__pipSpeech while the app is open (MainActivity), and where
// the reading is when the app comes back to the front (catchUp). Everything here runs on the main thread.
class ReadAloudService : Service() {
    private val main = Handler(Looper.getMainLooper())
    private lateinit var tts: TextToSpeech
    private var ready = false
    private lateinit var session: MediaSession
    private lateinit var focus: AudioFocusRequest
    private var queued = -1 // the last sentence handed to the voice (a few ahead, so there's no gap between them)
    private var shown = "" // what the notification shows, so it's redrawn only when that changes

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        val speech = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
        // A call, an alarm or another app's sound: the reading pauses, and play goes on from the notification.
        focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(speech).setWillPauseWhenDucked(true)
            .setOnAudioFocusChangeListener({ if (it < 0) pause(fromPage = false) }, main).build()
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CHANNEL, "Read aloud", NotificationManager.IMPORTANCE_LOW))
        session = MediaSession(this, "PipReader").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() = resume(fromPage = false)
                override fun onPause() = pause(fromPage = false)
                override fun onSkipToNext() = skip(1)
                override fun onSkipToPrevious() = skip(-1)
                override fun onStop() = stopFromNotification()
            })
            isActive = true
        }
        // The engine starts in its own time (its answer can even come before the constructor returns).
        tts = TextToSpeech(this) { status -> main.post { onReady(status == TextToSpeech.SUCCESS, speech) } }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_SPEAK -> {
                startForeground(NOTE, note(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
                begin()
            }
            ACTION_PLAY -> resume(fromPage = false)
            ACTION_PAUSE -> pause(fromPage = false)
            ACTION_NEXT -> skip(1)
            ACTION_PREVIOUS -> skip(-1)
            ACTION_STOP -> stopFromNotification()
        }
        if (job == null) finish()
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        if (instance === this) instance = null
        tts.shutdown()
        session.release()
        super.onDestroy()
    }

    private fun onReady(ok: Boolean, speech: AudioAttributes) {
        if (!ok) return fail("The phone's voice didn't start.")
        ready = true
        tts.setAudioAttributes(speech)
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String) { main.post { started(utteranceId) } }
            override fun onDone(utteranceId: String) { main.post { ended(utteranceId) } }
            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String) { main.post { if (mine(utteranceId) != null) fail("The phone's voice stopped.") } }
            override fun onError(utteranceId: String, errorCode: Int) = onError(utteranceId)
        })
        begin()
    }

    // ---- The voice ----

    private fun begin() {
        val j = job ?: return finish()
        if (!ready || paused) return show() // onReady begins; paused, play does
        if (!speaksIn(j.lang)) return fail("This phone has no voice for this language.")
        startAt(index)
    }

    private fun speaksIn(lang: String): Boolean {
        val locale = Locale.forLanguageTag(lang)
        return tts.setLanguage(locale) >= TextToSpeech.LANG_AVAILABLE || tts.setLanguage(Locale.forLanguageTag(locale.language)) >= TextToSpeech.LANG_AVAILABLE
    }

    private fun startAt(i: Int) {
        val j = job ?: return
        reading++
        tts.stop()
        index = i.coerceIn(0, j.sentences.size - 1)
        queued = index - 1
        paused = false
        finished = false
        tts.setSpeechRate(SpeechJob.speechRate(speed))
        getSystemService(AudioManager::class.java).requestAudioFocus(focus)
        queueAhead()
        show()
    }

    private fun queueAhead() {
        val j = job ?: return
        while (queued < minOf(index + 2, j.sentences.size - 1)) {
            queued++
            tts.speak(j.sentences[queued], TextToSpeech.QUEUE_ADD, null, "$reading/$queued")
        }
    }

    // The sentence an utterance of this reading reads, or null for an older one's news.
    private fun mine(utteranceId: String): Int? =
        utteranceId.split('/').takeIf { it.size == 2 && it[0] == "$reading" }?.get(1)?.toIntOrNull()

    private fun started(utteranceId: String) {
        val i = mine(utteranceId) ?: return
        index = i
        queueAhead()
        show()
        emit(SpeechEvents.script(id, "sentence", i))
    }

    private fun ended(utteranceId: String) {
        val i = mine(utteranceId) ?: return
        if (i < (job?.sentences?.size ?: 0) - 1) return
        finished = true
        emit(SpeechEvents.script(id, "done"))
        finish()
    }

    private fun fail(message: String) {
        paused = true // play tries this sentence again
        emit(SpeechEvents.script(id, "error", message = message))
        finish()
    }

    // ---- Pause, play, skip, speed, stop ----

    // TextToSpeech can't pause: the voice stops, and play reads the sentence it was on again.
    private fun pause(fromPage: Boolean) {
        if (job == null || paused || finished) return
        paused = true
        reading++
        if (ready) tts.stop()
        show()
        if (!fromPage) emit(SpeechEvents.script(id, "paused"))
    }

    private fun resume(fromPage: Boolean) {
        if (job == null || finished || !paused) return // after the end, the page starts again
        paused = false
        begin()
        if (!fromPage) emit(SpeechEvents.script(id, "resumed"))
    }

    private fun skip(by: Int) {
        if (job == null || finished || !ready) return
        val wasPaused = paused
        startAt(index + by)
        if (wasPaused) emit(SpeechEvents.script(id, "resumed"))
    }

    private fun changeRate() {
        if (job != null && ready && !paused && !finished) startAt(index)
    }

    // The notification's stop: the voice and the notification go; the page shows play, and play reads on from here.
    private fun stopFromNotification() {
        if (job != null && !paused && !finished) emit(SpeechEvents.script(id, "paused"))
        paused = true
        finish()
    }

    private fun finish() {
        reading++
        if (ready) tts.stop()
        getSystemService(AudioManager::class.java).abandonAudioFocusRequest(focus)
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    // ---- The notification and the lock screen ----

    private fun show() {
        val j = job ?: return
        val now = "${j.title}/${j.pageLabel(index)}/$paused"
        if (now == shown) return
        shown = now
        session.setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, j.title).putString(MediaMetadata.METADATA_KEY_ARTIST, j.pageLabel(index)).build())
        session.setPlaybackState(PlaybackState.Builder().setActions(ACTIONS)
            .setState(if (paused) PlaybackState.STATE_PAUSED else PlaybackState.STATE_PLAYING, PlaybackState.PLAYBACK_POSITION_UNKNOWN, if (paused) 0f else 1f).build())
        getSystemService(NotificationManager::class.java).notify(NOTE, note())
    }

    private fun note(): Notification {
        val j = job
        val open = packageManager.getLaunchIntentForPackage(packageName)?.let { PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE) }
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_read_aloud)
            .setContentTitle(j?.title ?: "PipReader")
            .setContentText(j?.pageLabel(index) ?: "")
            .setContentIntent(open)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .addAction(action(android.R.drawable.ic_media_previous, "Previous sentence", ACTION_PREVIOUS))
            .addAction(if (paused) action(android.R.drawable.ic_media_play, "Play", ACTION_PLAY) else action(android.R.drawable.ic_media_pause, "Pause", ACTION_PAUSE))
            .addAction(action(android.R.drawable.ic_media_next, "Next sentence", ACTION_NEXT))
            .addAction(action(android.R.drawable.ic_menu_close_clear_cancel, "Stop", ACTION_STOP))
            .setStyle(Notification.MediaStyle().setMediaSession(session.sessionToken).setShowActionsInCompactView(0, 1, 2))
            .build()
    }

    private fun action(icon: Int, title: String, what: String) = Notification.Action.Builder(
        Icon.createWithResource(this, icon), title,
        PendingIntent.getService(this, what.hashCode(), Intent(this, ReadAloudService::class.java).setAction(what), PendingIntent.FLAG_IMMUTABLE),
    ).build()

    companion object {
        private const val CHANNEL = "read_aloud"
        private const val NOTE = 1
        private const val ACTION_SPEAK = "tech.ghostchat.pipreader.read.SPEAK"
        private const val ACTION_PLAY = "tech.ghostchat.pipreader.read.PLAY"
        private const val ACTION_PAUSE = "tech.ghostchat.pipreader.read.PAUSE"
        private const val ACTION_NEXT = "tech.ghostchat.pipreader.read.NEXT"
        private const val ACTION_PREVIOUS = "tech.ghostchat.pipreader.read.PREVIOUS"
        private const val ACTION_STOP = "tech.ghostchat.pipreader.read.STOP"
        private const val ACTIONS = PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or
            PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_STOP

        // The reading, kept here so the page can catch up, and play again after the notification's stop.
        private var job: SpeechJob? = null
        private var id = ""
        private var index = 0
        private var speed = 1.0
        private var paused = false
        private var finished = false
        private var reading = 0 // each start, pause or stop: an older utterance's news is ignored
        private var instance: ReadAloudService? = null

        // MainActivity, while it's alive: each event, as a script for its web view.
        var events: ((String) -> Unit)? = null

        fun speak(context: Context, id: String, job: SpeechJob) {
            reading++
            instance?.let { if (it.ready) it.tts.stop() }
            this.job = job
            this.id = id
            index = job.start
            speed = job.rate
            paused = false
            finished = false
            context.startForegroundService(Intent(context, ReadAloudService::class.java).setAction(ACTION_SPEAK))
        }

        fun pause() {
            val service = instance
            if (service != null) service.pause(fromPage = true) else paused = true
        }

        fun resume(context: Context) {
            val service = instance
            if (service != null) return service.resume(fromPage = true)
            if (job == null || finished) return
            paused = false // stopped from the notification: the service starts again here
            context.startForegroundService(Intent(context, ReadAloudService::class.java).setAction(ACTION_SPEAK))
        }

        fun stop() {
            job = null
            instance?.finish()
        }

        fun rate(value: Double) {
            speed = value
            instance?.changeRate()
        }

        fun failed(id: String, message: String) = emit(SpeechEvents.script(id, "error", message = message))

        // Back in front: where the reading is, as the page would have heard it.
        fun catchUp(): List<String> {
            if (job == null) return emptyList()
            val now = SpeechEvents.script(id, "sentence", index)
            return when {
                finished -> listOf(now, SpeechEvents.script(id, "done"))
                paused -> listOf(now, SpeechEvents.script(id, "paused"))
                else -> listOf(now)
            }
        }

        private fun emit(script: String) {
            events?.invoke(script)
        }
    }
}
