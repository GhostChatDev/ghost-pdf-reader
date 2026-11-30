#!/bin/zsh
# Builds PipReader's website (npm run build) into the app's assets (assets/web), draws the icons, and builds the app.
# Run it after any change to the website: apps/android/build-web.sh   (then install: adb install -r app/build/outputs/apk/debug/app-debug.apk)
set -e
here=${0:A:h}; repo=${here:h:h}
cd $repo
npm run build
rm -rf $here/app/src/main/assets/web && mkdir -p $here/app/src/main/assets && cp -R dist $here/app/src/main/assets/web
rm -f $here/app/src/main/assets/web/sw.js # a service worker can't run from an app's assets; the app is offline anyway
node apps/android/tools/make-icons.mjs
cd $here
[ -f local.properties ] || echo "sdk.dir=$HOME/Library/Android/sdk" > local.properties
[ -n "$JAVA_HOME" ] || export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
./gradlew --quiet assembleDebug testDebugUnitTest
echo "Ready: app/build/outputs/apk/debug/app-debug.apk"
