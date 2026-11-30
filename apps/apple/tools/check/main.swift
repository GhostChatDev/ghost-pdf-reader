// Checks for the app's own code (run: apps/apple/tools/check.sh). The file server reads only inside the Web folder,
// types are right for the PDF engine's worker, and an export never overwrites a file already saved.
import Foundation

var failed = 0
func check(_ ok: Bool, _ what: String) { print(ok ? "ok   \(what)" : "FAIL \(what)"); if !ok { failed += 1 } }

let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("pipreader-check-\(UUID().uuidString)")
let web = tmp.appendingPathComponent("Web")
try! FileManager.default.createDirectory(at: web.appendingPathComponent("assets"), withIntermediateDirectories: true)
try! "<html>".write(to: web.appendingPathComponent("index.html"), atomically: true, encoding: .utf8)
try! "worker".write(to: web.appendingPathComponent("assets/pdf.worker.min.mjs"), atomically: true, encoding: .utf8)
try! "secret".write(to: tmp.appendingPathComponent("outside.txt"), atomically: true, encoding: .utf8)
let root = web.standardizedFileURL

check(WebAssets.read("index.html", in: root) != nil, "serves the website's files")
check(WebAssets.read("assets/pdf.worker.min.mjs", in: root) != nil, "serves the PDF engine's worker")
check(WebAssets.read("../outside.txt", in: root) == nil, "never a file outside the Web folder (../)")
check(WebAssets.read("%2e%2e/outside.txt", in: root) == nil, "never outside, even percent-encoded")
check(WebAssets.read("assets/../../outside.txt", in: root) == nil, "never outside through a subfolder")
check(WebAssets.mime(for: "mjs").hasPrefix("text/javascript"), "module scripts are JavaScript (the worker loads)")
check(WebAssets.mime(for: "webmanifest") == "application/manifest+json", "the manifest's type")

let saves = tmp.appendingPathComponent("saves")
try! FileManager.default.createDirectory(at: saves, withIntermediateDirectories: true)
let first = ReaderCoordinator.freeName("notes.md", in: saves)
check(first.lastPathComponent == "notes.md", "a new export keeps its name")
try! "x".write(to: first, atomically: true, encoding: .utf8)
check(ReaderCoordinator.freeName("notes.md", in: saves).lastPathComponent == "notes 2.md", "a second one never overwrites the first")
check(ReaderCoordinator.freeName("a/b.pdf", in: saves).deletingLastPathComponent().standardizedFileURL == saves.standardizedFileURL, "a name with a slash stays in the folder")
check(ReaderCoordinator.opensOutside(URL(string: "https://ghostchat.tech/reader")!), "Ghost Chat (Ask AI) opens in the browser")
check(!ReaderCoordinator.opensOutside(URL(string: "pipreader://app/index.html")!), "the reader itself stays in the app")
check(!ReaderCoordinator.opensOutside(URL(string: "blob:pipreader://app/123")!), "files in memory stay in the app")

try? FileManager.default.removeItem(at: tmp)
print(failed == 0 ? "all passed" : "\(failed) failed")
exit(failed == 0 ? 0 : 1)
