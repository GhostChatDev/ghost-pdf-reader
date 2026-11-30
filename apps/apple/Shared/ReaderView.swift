import SwiftUI
import WebKit
#if os(iOS)
import UIKit
typealias PlatformViewRepresentable = UIViewRepresentable
#else
import AppKit
typealias PlatformViewRepresentable = NSViewRepresentable
#endif

// The reader: PipReader's own website, served from inside the app (WebAssets.swift). What a web view doesn't do by
// itself is done here: links to other sites (Ghost Chat for Ask AI) open in the browser, exports are saved as files,
// Print prints, read aloud uses the app's own voice (SpeechBridge), and on the Mac the file button shows an Open panel.
struct ReaderView: PlatformViewRepresentable {
    func makeCoordinator() -> ReaderCoordinator { ReaderCoordinator() }

    #if os(iOS)
    func makeUIView(context: Context) -> WKWebView { makeWebView(context.coordinator) }
    func updateUIView(_ view: WKWebView, context: Context) {}
    #else
    func makeNSView(context: Context) -> WKWebView { makeWebView(context.coordinator) }
    func updateNSView(_ view: WKWebView, context: Context) {}
    #endif

    private func makeWebView(_ coordinator: ReaderCoordinator) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default() // the library and settings stay between launches
        config.setURLSchemeHandler(WebAssets(), forURLScheme: WebAssets.scheme)
        // Print: a web view ignores window.print(), so it asks the app (ReaderCoordinator.printPage).
        let printBridge = WKUserScript(source: "window.print = function () { window.webkit.messageHandlers.print.postMessage(null); };", injectionTime: .atDocumentStart, forMainFrameOnly: true)
        config.userContentController.addUserScript(printBridge)
        config.userContentController.add(coordinator, name: "print")
        // Read aloud: the app's own voice (SpeechBridge), which keeps reading with the screen locked.
        config.userContentController.addUserScript(WKUserScript(source: SpeechBridge.pageScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController.add(coordinator.speech, name: "speech")
        #if DEBUG
        // Development: the page's errors in the system log ("PipReader page:"), to see what a blank screen hides.
        let logBridge = WKUserScript(source: "(function(){var s=function(m){try{window.webkit.messageHandlers.log.postMessage(String(m))}catch(e){}};window.addEventListener('error',function(e){var t=e.target;s(t&&t!==window&&t.src?('failed to load '+t.src):('error: '+e.message+' at '+e.filename+':'+e.lineno))},true);window.addEventListener('unhandledrejection',function(e){s('rejection: '+(e.reason&&e.reason.message||e.reason))});var ce=console.error;console.error=function(){s('console.error: '+Array.prototype.join.call(arguments,' '));ce.apply(console,arguments)};document.addEventListener('DOMContentLoaded',function(){s('loaded '+location.href)});})();", injectionTime: .atDocumentStart, forMainFrameOnly: true)
        config.userContentController.addUserScript(logBridge)
        let probe = WKUserScript(source: "setTimeout(function(){var r=document.getElementById('root');window.webkit.messageHandlers.log.postMessage('after 3 s: root children '+(r?r.children.length:'none')+', text '+document.body.innerText.length+', secure '+window.isSecureContext+', idb '+(typeof indexedDB)+', library '+document.querySelectorAll('.file-list .file-open').length+', pages drawn '+document.querySelectorAll('canvas').length)},3000);", injectionTime: .atDocumentEnd, forMainFrameOnly: true)
        config.userContentController.addUserScript(probe)
        config.userContentController.add(coordinator, name: "log")
        #endif
        #if os(iOS)
        config.allowsInlineMediaPlayback = true
        #endif
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = coordinator
        view.uiDelegate = coordinator
        coordinator.webView = view
        coordinator.speech.webView = view
        #if DEBUG
        if #available(iOS 16.4, macOS 13.3, *) { view.isInspectable = true }
        #endif
        #if os(iOS)
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.isOpaque = false
        view.backgroundColor = UIColor(named: "LaunchBackground")
        #else
        view.setValue(false, forKey: "drawsBackground")
        #endif
        view.load(URLRequest(url: WebAssets.start))
        return view
    }
}

final class ReaderCoordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandler {
    weak var webView: WKWebView?
    let speech = SpeechBridge()
    private var saving: [ObjectIdentifier: URL] = [:]

    // A new page in the web view: the page that asked for a reading is gone, so the voice stops.
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { speech.stop() }

    #if DEBUG
    // Development only: `-PipReaderTestFile <path in the app's folder>` hands that file to PipReader's own file button,
    // as a pick would, so the PDF engine and the library can be checked in the Simulator (whose file picker ignores
    // scripted taps). Never in a release build.
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let args = ProcessInfo.processInfo.arguments
        guard let i = args.firstIndex(of: "-PipReaderTestFile"), i + 1 < args.count else { return }
        let path = args[i + 1]
        let file = path.hasPrefix("/") ? URL(fileURLWithPath: path) : FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent(path)
        guard let data = try? Data(contentsOf: file) else { NSLog("PipReader page: test file not found: %@", file.path); return }
        let js = """
        (function(){var b=atob('\(data.base64EncodedString())'),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);
        var f=new File([u],\(String(reflecting: file.lastPathComponent)),{type:'application/pdf'});var n=0;
        (function go(){var el=document.querySelector('input[type=file]');if(!el){var gs=Array.prototype.find.call(document.querySelectorAll('button'),function(b){return /Get Started/.test(b.textContent)});if(gs)gs.click();if(n++<50)setTimeout(go,200);return}
        var dt=new DataTransfer();dt.items.add(f);el.files=dt.files;el.dispatchEvent(new Event('change',{bubbles:true}));
        window.webkit.messageHandlers.log.postMessage('test file handed to the file button: '+f.name)})()})()
        """
        webView.evaluateJavaScript(js) { _, err in if let err { NSLog("PipReader page: test file failed: %@", err.localizedDescription) } }
    }
    #endif

    // ---- Links: the reader stays in the app; any other site opens in the browser ----

    static func opensOutside(_ url: URL) -> Bool {
        guard let scheme = url.scheme?.lowercased() else { return false }
        return ["http", "https", "mailto", "tel"].contains(scheme)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        if action.shouldPerformDownload { return .download } // <a download>: exports
        guard let url = action.request.url else { return .cancel }
        if Self.opensOutside(url) {
            if action.targetFrame?.isMainFrame ?? true { await openOutside(url) }
            return .cancel
        }
        return .allow
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        response.canShowMIMEType ? .allow : .download
    }

    // window.open / target=_blank: a site opens in the browser, never in a second web view.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, Self.opensOutside(url) { Task { @MainActor in self.openOutside(url) } }
        return nil
    }

    @MainActor private func openOutside(_ url: URL) {
        #if os(iOS)
        UIApplication.shared.open(url)
        #else
        NSWorkspace.shared.open(url)
        #endif
    }

    // ---- Exports: saved as files (iPhone/iPad: the Files app, in PipReader's folder; Mac: Downloads) ----

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        #if os(iOS)
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        #else
        let folder = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        #endif
        let url = Self.freeName(suggestedFilename.isEmpty ? "PipReader export" : suggestedFilename, in: folder)
        saving[ObjectIdentifier(download)] = url
        return url
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let url = saving.removeValue(forKey: ObjectIdentifier(download)) else { return }
        #if os(iOS)
        say("Saved", "\(url.lastPathComponent) is in the Files app, in On My iPhone › PipReader.")
        #else
        NSWorkspace.shared.activateFileViewerSelecting([url])
        #endif
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        saving.removeValue(forKey: ObjectIdentifier(download))
        say("Not saved", error.localizedDescription)
    }

    // "notes.md" taken: "notes 2.md", "notes 3.md", …
    static func freeName(_ name: String, in folder: URL) -> URL {
        let safe = name.replacingOccurrences(of: "/", with: "-")
        var url = folder.appendingPathComponent(safe)
        let base = (safe as NSString).deletingPathExtension, ext = (safe as NSString).pathExtension
        var n = 2
        while FileManager.default.fileExists(atPath: url.path) {
            url = folder.appendingPathComponent(ext.isEmpty ? "\(base) \(n)" : "\(base) \(n).\(ext)")
            n += 1
        }
        return url
    }

    // ---- Print ----

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "print" { printPage() }
        if message.name == "log" { NSLog("PipReader page: %@", String(describing: message.body)) }
    }

    private func printPage() {
        guard let webView else { return }
        #if os(iOS)
        let printer = UIPrintInteractionController.shared
        printer.printFormatter = webView.viewPrintFormatter()
        printer.present(animated: true)
        #else
        let operation = webView.printOperation(with: NSPrintInfo.shared)
        operation.view?.frame = webView.bounds
        if let window = webView.window { operation.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil) }
        #endif
    }

    // ---- Mac: the file button ("Choose files", "Add More") shows an Open panel ----

    #if os(macOS)
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.canChooseFiles = true
        panel.message = "Choose documents for PipReader. They're read on this Mac and never uploaded."
        if let window = webView.window {
            panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
        } else {
            completionHandler(panel.runModal() == .OK ? panel.urls : nil)
        }
    }
    #endif

    // ---- The page's own alerts and confirms (rename, remove) ----

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
        await withCheckedContinuation { done in ask(message, buttons: ["OK"]) { _ in done.resume() } }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool {
        await withCheckedContinuation { done in ask(message, buttons: ["OK", "Cancel"]) { done.resume(returning: $0 == 0) } }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo) async -> String? {
        await withCheckedContinuation { done in askText(prompt, defaultText ?? "") { done.resume(returning: $0) } }
    }

    // ---- Small native dialogs ----

    private func say(_ title: String, _ message: String) { ask("\(title)\n\n\(message)", buttons: ["OK"]) { _ in } }

    private func ask(_ message: String, buttons: [String], then: @escaping (Int) -> Void) {
        DispatchQueue.main.async {
            #if os(iOS)
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            for (i, b) in buttons.enumerated() { alert.addAction(UIAlertAction(title: b, style: i == 1 ? .cancel : .default) { _ in then(i) }) }
            Self.top()?.present(alert, animated: true)
            #else
            let alert = NSAlert()
            alert.messageText = message
            for b in buttons { alert.addButton(withTitle: b) }
            then(alert.runModal().rawValue - NSApplication.ModalResponse.alertFirstButtonReturn.rawValue)
            #endif
        }
    }

    private func askText(_ prompt: String, _ text: String, then: @escaping (String?) -> Void) {
        DispatchQueue.main.async {
            #if os(iOS)
            let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
            alert.addTextField { $0.text = text }
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in then(nil) })
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in then(alert.textFields?.first?.text ?? "") })
            Self.top()?.present(alert, animated: true)
            #else
            let alert = NSAlert()
            alert.messageText = prompt
            let field = NSTextField(string: text)
            field.frame = NSRect(x: 0, y: 0, width: 280, height: 24)
            alert.accessoryView = field
            alert.addButton(withTitle: "OK")
            alert.addButton(withTitle: "Cancel")
            then(alert.runModal() == .alertFirstButtonReturn ? field.stringValue : nil)
            #endif
        }
    }

    #if os(iOS)
    private static func top() -> UIViewController? {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        var top = scene?.windows.first(where: \.isKeyWindow)?.rootViewController
        while let next = top?.presentedViewController { top = next }
        return top
    }
    #endif
}
