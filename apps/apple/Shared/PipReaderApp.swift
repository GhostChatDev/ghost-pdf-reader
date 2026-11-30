import SwiftUI

// PipReader: the website's reader, built into the app (ReaderView.swift). Same app for iPhone, iPad and Mac.
@main
struct PipReaderApp: App {
    var body: some Scene {
        WindowGroup {
            ReaderView()
                .ignoresSafeArea(edges: .bottom)
                .background(Color("LaunchBackground"))
        }
        #if os(macOS)
        .defaultSize(width: 1280, height: 860)
        .commands { CommandGroup(replacing: .newItem) {} } // one window: the library lives inside it
        #endif
    }
}
