#!/bin/zsh
# Builds PipReader's website (npm run build) into the app's Web folder, draws the icons and generates the Xcode
# project. Run it after any change to the website, before building the app: apps/apple/build-web.sh
set -e
here=${0:A:h}; repo=${here:h:h}
cd $repo
npm run build
rm -rf $here/Web && cp -R dist $here/Web
node apps/apple/tools/make-app-icons.mjs
cd $here && xcodegen generate --quiet
echo "Ready: open apps/apple/PipReader.xcodeproj (schemes PipReader-iOS and PipReader-macOS)"
