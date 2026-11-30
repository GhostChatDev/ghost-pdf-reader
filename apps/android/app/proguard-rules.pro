# The page calls these through window.PipReaderApp and window.PipReaderSpeech: keep their names.
-keepclassmembers class tech.ghostchat.pipreader.PageBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class tech.ghostchat.pipreader.SpeechBridge {
    @android.webkit.JavascriptInterface <methods>;
}
