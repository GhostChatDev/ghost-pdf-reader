# The page calls these through window.PipReaderApp: keep their names.
-keepclassmembers class tech.ghostchat.pipreader.PageBridge {
    @android.webkit.JavascriptInterface <methods>;
}
