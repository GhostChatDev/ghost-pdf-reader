import AVFoundation
import MediaPlayer
import WebKit
#if os(iOS)
import UIKit
#else
import AppKit
#endif

// Read aloud with the app's own voice (docs/READ-ALOUD.md). The page hands the app its whole queue of sentences at once
// and the app reads it by itself, so reading goes on with the screen locked or the app in the background (iPhone and
// iPad: background audio), when the page's scripts are paused. The lock screen and Control Center show the document and
// its page, and can pause, play and skip a sentence. The app tells the page where it is through window.__pipSpeech.
final class SpeechBridge: NSObject, WKScriptMessageHandler, AVSpeechSynthesizerDelegate {
    // Added before the page's scripts, main frame only (ReaderView). No backslashes in it: tests/app-voice-apple.test.mjs
    // runs it as JavaScript.
    static let pageScript = """
    (function () {
      if (window.PipReaderSpeech) return;
      var post = function (m) { window.webkit.messageHandlers.speech.postMessage(m); };
      window.PipReaderSpeech = {
        speak: function (id, job) { post({ op: 'speak', id: String(id), job: String(job) }); },
        pause: function () { post({ op: 'pause' }); },
        resume: function () { post({ op: 'resume' }); },
        stop: function () { post({ op: 'stop' }); },
        rate: function (value) { post({ op: 'rate', value: Number(value) }); }
      };
    })();
    """

    struct Job: Decodable { var sentences: [String]; var pages: [Int]?; var lang: String?; var rate: Double?; var title: String?; var start: Int? }
    // A sentence handed to the voice, and the reading it belongs to: news from an older reading never moves the page.
    private final class Line: AVSpeechUtterance { var index = 0; var reading = 0 }

    weak var webView: WKWebView?
    private let synth = AVSpeechSynthesizer()
    private var id = ""
    private var job: Job?
    private var voice: AVSpeechSynthesisVoice?
    private var rate = 1.0
    private var index = 0 // the sentence being read
    private var queued = -1 // the last sentence handed to the voice (it gets a few ahead, so there's no gap between them)
    private var reading = 0
    private var paused = false
    private var finished = false

    override init() {
        super.init()
        synth.delegate = self
        let center = MPRemoteCommandCenter.shared()
        remote(center.playCommand) { $0.resume(fromPage: false) }
        remote(center.pauseCommand) { $0.pause(fromPage: false) }
        remote(center.togglePlayPauseCommand) { $0.paused ? $0.resume(fromPage: false) : $0.pause(fromPage: false) }
        remote(center.nextTrackCommand) { $0.skip(1) }
        remote(center.previousTrackCommand) { $0.skip(-1) }
        #if os(iOS)
        NotificationCenter.default.addObserver(self, selector: #selector(catchUp), name: UIApplication.willEnterForegroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(interrupted(_:)), name: AVAudioSession.interruptionNotification, object: nil)
        #else
        NotificationCenter.default.addObserver(self, selector: #selector(catchUp), name: NSApplication.didBecomeActiveNotification, object: nil)
        #endif
    }

    // The lock screen, Control Center, headphones: play, pause, the next or previous sentence.
    private func remote(_ command: MPRemoteCommand, _ act: @escaping (SpeechBridge) -> Void) {
        _ = command.addTarget { [weak self] _ in
            guard let self, self.job != nil else { return .noActionableNowPlayingItem }
            act(self)
            return .success
        }
    }

    // ---- What the page asks ----

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        // Only PipReader's own page (pipreader://app), never a frame inside it.
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == WebAssets.scheme,
              let body = message.body as? [String: Any], let op = body["op"] as? String else { return }
        switch op {
        case "speak": speak(id: body["id"] as? String ?? "", job: body["job"] as? String ?? "")
        case "pause": pause(fromPage: true)
        case "resume": resume(fromPage: true)
        case "stop": stop()
        case "rate": setRate((body["value"] as? NSNumber)?.doubleValue ?? 1)
        default: break
        }
    }

    static func job(from json: String) -> Job? {
        guard let job = try? JSONDecoder().decode(Job.self, from: Data(json.utf8)), !job.sentences.isEmpty else { return nil }
        return job
    }

    func speak(id: String, job json: String) {
        guard let job = Self.job(from: json) else {
            stop()
            return send(["id": id, "type": "error", "message": "There was nothing to read."])
        }
        self.id = id
        self.job = job
        rate = job.rate ?? 1
        voice = Self.voice(for: job.lang ?? "en-US")
        start(at: min(max(job.start ?? 0, 0), job.sentences.count - 1))
    }

    func stop() {
        reading += 1
        synth.stopSpeaking(at: .immediate)
        job = nil
        paused = false
        finished = false
        nowPlaying()
        audio(on: false)
    }

    // Pausing stops the voice, and play reads the sentence it was on again: AVSpeechSynthesizer's own pause said yes
    // but kept reading in the iOS 27 Simulator, and after a long pause or a call it can't go on anyway.
    private func pause(fromPage: Bool) {
        guard job != nil, !paused, !finished else { return }
        paused = true
        reading += 1
        synth.stopSpeaking(at: .immediate)
        nowPlaying()
        if !fromPage { send(["id": id, "type": "paused"]) }
    }

    private func resume(fromPage: Bool) {
        guard job != nil, !finished, paused || !synth.isSpeaking else { return } // after the end, the page starts again
        start(at: index)
        if !fromPage { send(["id": id, "type": "resumed"]) }
    }

    // A new speed: the sentence being read starts again at it (paused, when reading goes on).
    private func setRate(_ value: Double) {
        rate = value
        if job != nil, !paused, !finished { start(at: index) }
    }

    private func skip(_ by: Int) {
        guard let job, !finished else { return }
        let wasPlaying = !paused && !finished
        start(at: min(max(index + by, 0), job.sentences.count - 1))
        if !wasPlaying { send(["id": id, "type": "resumed"]) }
    }

    // ---- The voice ----

    private func start(at i: Int) {
        reading += 1
        synth.stopSpeaking(at: .immediate)
        paused = false
        finished = false
        index = i
        queued = i - 1
        audio(on: true)
        queueAhead()
        nowPlaying()
    }

    private func queueAhead() {
        guard let job else { return }
        while queued < min(index + 2, job.sentences.count - 1) {
            queued += 1
            let line = Line(string: job.sentences[queued])
            line.index = queued
            line.reading = reading
            line.voice = voice
            line.rate = Self.utteranceRate(rate)
            synth.speak(line)
        }
    }

    // 1 is the normal speed: AVSpeechUtteranceDefaultSpeechRate × rate, inside what the voice can do.
    static func utteranceRate(_ rate: Double) -> Float {
        min(AVSpeechUtteranceMaximumSpeechRate, max(AVSpeechUtteranceMinimumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * Float(rate)))
    }

    // The document's language: the same language and region first, then the same language; an enhanced or premium voice
    // if the device has one, else the system's voice for it; never a novelty voice.
    static func voice(for lang: String) -> AVSpeechSynthesisVoice? {
        let norm = { (s: String) in s.lowercased().replacingOccurrences(of: "_", with: "-") }
        let want = norm(lang), base = want.split(separator: "-").first.map(String.init) ?? want
        let voices = AVSpeechSynthesisVoice.speechVoices().filter { !$0.voiceTraits.contains(.isNoveltyVoice) && !$0.voiceTraits.contains(.isPersonalVoice) }
        let exact = voices.filter { norm($0.language) == want }
        let same = exact.isEmpty ? voices.filter { norm($0.language).split(separator: "-").first.map(String.init) == base } : exact
        let best = same.max { $0.quality.rawValue < $1.quality.rawValue }
        if let best, best.quality != .default { return best }
        return AVSpeechSynthesisVoice(language: lang) ?? best
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
        DispatchQueue.main.async { [self] in
            guard let line = utterance as? Line, line.reading == reading else { return }
            index = line.index
            queueAhead()
            nowPlaying()
            send(["id": id, "type": "sentence", "index": index])
        }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        DispatchQueue.main.async { [self] in
            guard let line = utterance as? Line, line.reading == reading, let job, line.index == job.sentences.count - 1 else { return }
            finished = true
            nowPlaying()
            audio(on: false)
            send(["id": id, "type": "done"])
        }
    }

    // ---- The device: audio, the lock screen, coming back to the front ----

    private func audio(on: Bool) {
        #if os(iOS)
        let session = AVAudioSession.sharedInstance()
        if on {
            try? session.setCategory(.playback, mode: .spokenAudio)
            try? session.setActive(true)
        } else {
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
        }
        #endif
    }

    private func nowPlaying() {
        let center = MPNowPlayingInfoCenter.default()
        guard let job else {
            center.nowPlayingInfo = nil
            #if os(macOS)
            center.playbackState = .stopped
            #endif
            return
        }
        var info: [String: Any] = [MPMediaItemPropertyTitle: job.title ?? "PipReader", MPNowPlayingInfoPropertyPlaybackRate: paused || finished ? 0.0 : 1.0]
        if let pages = job.pages, pages.indices.contains(index) { info[MPMediaItemPropertyArtist] = "Page \(pages[index])" }
        center.nowPlayingInfo = info
        #if os(macOS)
        center.playbackState = paused || finished ? .paused : .playing
        #endif
    }

    // Back to the front: the page's scripts were paused, so it hears where the reading is now.
    @objc private func catchUp() {
        guard job != nil else { return }
        send(["id": id, "type": "sentence", "index": index])
        if finished { send(["id": id, "type": "done"]) } else if paused { send(["id": id, "type": "paused"]) }
    }

    #if os(iOS)
    // A call or an alarm: the reading pauses, and the lock screen's play goes on.
    @objc private func interrupted(_ note: Notification) {
        guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt, AVAudioSession.InterruptionType(rawValue: raw) == .began else { return }
        pause(fromPage: false)
    }
    #endif

    private func send(_ event: [String: Any]) {
        guard let webView, let data = try? JSONSerialization.data(withJSONObject: event), let json = String(data: data, encoding: .utf8) else { return }
        var js = "window.__pipSpeech && window.__pipSpeech(\(json));"
        #if DEBUG
        // Development: each event as it's sent (the page may be paused in the background) and, a moment later, the bar's
        // sentence, in the system log ("PipReader speech:", "PipReader page:").
        NSLog("PipReader speech: %@", json)
        js += "setTimeout(function(){var b=document.querySelector('.read-aloud-now');window.webkit.messageHandlers.log.postMessage('read aloud '+JSON.stringify(\(json))+' bar: '+(b?b.textContent:'none'))},300);"
        #endif
        webView.evaluateJavaScript(js, completionHandler: nil)
    }
}
