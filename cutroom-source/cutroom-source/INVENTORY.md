# CutRoom source export: INVENTORY

Export only. No code was changed for this export. Exceptions: `android/build.sh` is a copy of the original with the keystore password removed (it now reads `KS_PASS` from the environment and uses paths relative to its own folder).
Contains no keystore, no password, no API keys and no customer data (checked with a text search for key patterns).

## Structure

```
CutRoom-source/
  INVENTORY.md            this file
  web/                    the editor (HTML/CSS/JS), the real source
    app.js                whole editor engine and logic (about 121 KB, ES module, runs inside initEditor)
    body.html             UI markup (Arabic RTL)
    style.css             styles
    assemble.py           builds one standalone index.html from the three files above
    ai.js fx.js tools.js lib.js cmd.js sfx.js
                          the modules, ALREADY spliced into app.js. Kept as readable parts. app.js is the source of truth
    patch1.py             one-time patch script used earlier (history only)
    old-versions/         app.v3..v6.bak, body.v3..v6.bak: snapshots before each work round
  android/                native Android shell
    build.sh              command-line build (no Gradle)
    app/AndroidManifest.xml
    app/src/com/cutroom/app/MainActivity.java   WebView shell and native bridge
    app/res/              icon and strings
    app/assets/index.html the built web app (output of web/assemble.py)
    app/assets/lib/       asset library: manifest.json, sfx/ (129 ogg), music/ (12 ogg), fonts/ (11 ttf), vid/ (16 mp4), img/
  hosted-file-variant/    older web-only variant for the hosted File viewer (React wrapper, v2). Outdated
  tools/
    asset-generators/     the scripts listed here (gen_vid.py made the 16 video loops; mk_audio.py made the sfx/music oggs; kdl.sh downloads Kenney packs). 
    lib-license-sources/  Kenney download metadata (cj_*.txt)
    tests/                manual Playwright scripts (t6, t8, t9, t10). Not an automated suite
```

## Main files and roles

- `web/app.js`: state `S` (clips, v2, ovs, txts, subs, auds, fxs, master), canvas drawing (`draw`, `drawClip`, `drawText`, `drawOv`, `drawFxs`), playback, timeline, undo, export (MediaRecorder), auto-subtitles, auto-edit (`runAutoEdit`, `learnStyle`, `applyStyle`), quick tools, library UI, command box and Gemini calls.
- `android/app/src/com/cutroom/app/MainActivity.java`: loads `assets/index.html` in a WebView, file picker, saves exports to Movies/CutRoom, JS bridge (`getPref/setPref`, `httpGet`, `httpPost`, `download`, `getKey/setKey`), serves downloaded cache files.
- `android/app/assets/lib/manifest.json`: every library item with pack, license and source URL.

## How to run (no build needed)

1. `cd web && python3 assemble.py`. It writes `index.html`. NOTE: the script has hard-coded `/downloads/cr2` and `/downloads/apk/...` paths and also writes into `/downloads/cutfile`. Edit those paths, or create those folders, before running.
2. Serve the app together with the library: copy the built `index.html` into `android/app/assets/` (it already has a built copy there) and run `cd android/app/assets && python3 -m http.server 8000`. Open `http://localhost:8000/index.html` in Chrome (phone-sized window).
3. Without the `lib/` folder next to it the app still works, the Library tab just says it is only in the APK.
4. The app loads the Whisper library from the jsDelivr CDN at runtime (internet needed for auto-subtitles only).

See BUILD_GUIDE.md for the full build steps with verified download sources, and AUDIO_AND_ASSET_PIPELINE.md for the audio and asset pipeline and its missing steps.

## How to build the APK (short version)

Needs: JDK 17 (built with Temurin 17.0.21.1), Android build-tools 33.0.2 and the android-33 platform folder (`android.jar`), `zip`, Linux x86_64. Place them as `android/jdk-17.0.21.1+2/` and `android/sdk/android-13/` (the layout `build.sh` expects), then:

```
cd android
export KS_PASS='your-keystore-password'
bash build.sh        # produces CutRoom.apk, signed
```
- `build.sh` compiles resources with aapt2, compiles `MainActivity.java` with javac and d8, aligns with zipalign and signs with apksigner. minSdk 29, targetSdk 33, versionCode 1, versionName 1.0.
- **WARNING:** if `android/cutroom.keystore` is missing, `build.sh` creates a NEW keystore. An APK signed with a new key will NOT update the installed app (Android refuses). Put the original keystore in `android/` before building.
- To release an update: raise `--version-code` in `build.sh`, run `assemble.py` first so `assets/index.html` is current.

## What cannot be exported

- **Signing keystore** (`cutroom.keystore`) and its password: excluded on purpose. They live only in my sandbox (see the backup advice in the report).
- **JDK 17 and Android SDK tools** (about 120 MB, not source): not included. They are downloadable from Adoptium (Temurin 17) and Google's Android repository (build-tools 33.0.2, platform android-33). Verified URLs and the JDK checksum are in BUILD_GUIDE.md.
- Playwright and Chrome used for tests are tools of my sandbox, not part of the project.
- The three user reference videos, the legacy `cutroom/` prototype folder with sample footage, screenshots and the built `CutRoom.apk`: left out (user media or build output). The APK can be rebuilt, or I can send it again.
- Third-party audio, fonts and the transformers.js library are not rewritten by us. Audio and fonts are included under CC0 and OFL (details in `android/app/assets/lib/manifest.json`). The transformers.js library is not bundled and is fetched from a CDN at runtime.
- Git history: none exists.
