#!/bin/zsh
# Compiles the app's own code with its checks (tools/check/main.swift) for this Mac and runs them.
set -e
here=${0:A:h:h}
swiftc -O -o ${TMPDIR:-/tmp}/pipreader-check $here/Shared/WebAssets.swift $here/Shared/ReaderView.swift $here/Shared/SpeechBridge.swift $here/tools/check/main.swift
${TMPDIR:-/tmp}/pipreader-check
