import Foundation
import WebKit

// Serves the built website (the Web folder in the app) at pipreader://app/. A real origin of its own, not file://, so
// the library (IndexedDB), settings (localStorage) and the PDF engine's worker work as on the website.
final class WebAssets: NSObject, WKURLSchemeHandler {
    static let scheme = "pipreader"
    static let start = URL(string: "pipreader://app/index.html")!
    private let root: URL? = Bundle.main.url(forResource: "Web", withExtension: nil)?.standardizedFileURL

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let path = url.path.isEmpty || url.path == "/" ? "index.html" : String(url.path.dropFirst())
        guard let root, let data = Self.read(path, in: root) else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Length": "0"])!)
            task.didFinish()
            return
        }
        // The site's scripts load with crossorigin (Vite's module script, the PDF engine's worker), so they get the CORS
        // header a web server would send. Only the app's own files are ever served here.
        let headers = ["Content-Type": Self.mime(for: (path as NSString).pathExtension), "Content-Length": String(data.count), "Cache-Control": "no-cache", "Access-Control-Allow-Origin": "*"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    // Only files inside the Web folder: "../" can't reach anything else in the app.
    static func read(_ path: String, in root: URL) -> Data? {
        let file = root.appendingPathComponent(path.removingPercentEncoding ?? path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/") else { return nil }
        return try? Data(contentsOf: file)
    }

    static func mime(for ext: String) -> String {
        switch ext.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json": return "application/json"
        case "webmanifest": return "application/manifest+json"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "wasm": return "application/wasm"
        case "woff2": return "font/woff2"
        case "ttf": return "font/ttf"
        case "ico": return "image/x-icon"
        case "pdf": return "application/pdf"
        default: return "application/octet-stream"
        }
    }
}
