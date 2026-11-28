# BUILD_GUIDE: CutRoom Android APK and web build

Status when written (2026-11-28): the APK built and signed successfully on 2026-11-27 23:32 (8,917,738 bytes). Build time is about 5 seconds. It has not been installed on a real phone.

## 1. Requirements (Linux x86_64)

| Tool | Version used | Verified download (checked 2026-11-28) |
|---|---|---|
| JDK | Eclipse Temurin 17.0.21.1+2 (x64 linux) | https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.21.1%2B2/OpenJDK17U-jdk_x64_linux_hotspot_17.0.21.1_2.tar.gz . SHA-256 `0b0ac5eab6db6abaec68c9913bcddb31321e5da411c45073d520d9c125e6f7b4` (from the Adoptium API, and it matches the archive used for the original build) |
| Android build-tools | 33.0.2 | https://dl.google.com/android/repository/build-tools_r33.0.2-linux.zip (56,003,588 bytes, same size as the original download) |
| Android platform | android-33 (platform-33 revision 2, contains android.jar) | https://dl.google.com/android/repository/platform-33_r02.zip (67,334,130 bytes, same size as the original download) |
| zip, python3 | any | system packages |

Newer JDK 17 patch releases should also work, but only the version above was used. The Google archives are Google's public SDK repository files. I verified URL and exact file size, not a publisher checksum.

## 2. Folder layout expected by build.sh

```
android/
  build.sh
  app/                      (AndroidManifest.xml, res/, src/, assets/)
  jdk-17.0.21.1+2/          (unpack the JDK tar.gz here)
  sdk/android-13/           (build-tools-33.0.2 content AND android.jar together)
  cutroom.keystore          (YOU supply it. Not in this export)
```
The `sdk/android-13/` folder is a merge: unzip build-tools (it contains a folder named `android-13`) and unzip the platform zip (also a folder named `android-13`) into `sdk/`, so that `sdk/android-13/` holds `aapt2`, `zipalign`, `lib/apksigner.jar`, `lib/d8.jar` and `android.jar`. Commands:

```
mkdir -p android/sdk && cd android/sdk
unzip build-tools_r33.0.2-linux.zip     # creates android-13/
unzip platform-33_r02.zip               # adds android.jar into android-13/
cd .. && tar xzf OpenJDK17U-jdk_x64_linux_hotspot_17.0.21.1_2.tar.gz   # creates jdk-17.0.21.1+2/
```

## 3. Steps

1. (Only if you changed the web code) `cd web && python3 assemble.py`. It reads app.js, body.html and style.css and writes index.html into `android/app/assets/`. The script has hard-coded `/downloads/...` paths. Change them to your folders. It also writes the hosted-file variant files, which you can ignore.
2. Put the ORIGINAL keystore at `android/cutroom.keystore`. Key alias is `cutroom`.
3. `cd android && export KS_PASS='...' && bash build.sh`.
4. Result: `android/CutRoom.apk`. Last lines of the script run `apksigner verify`.

What build.sh does: aapt2 compile and link (minSdk 29, targetSdk 33, versionCode 1, versionName 1.0, assets packaged), javac on MainActivity.java (source/target 8), d8 to classes.dex, adds it to the APK, zipalign, apksigner sign.

## 4. Updating the installed app

- Same package `com.cutroom.app` and same keystore, and a HIGHER versionCode (edit `--version-code` in build.sh) or Android will refuse the update.
- If `cutroom.keystore` is not present, build.sh generates a NEW key. That APK cannot replace the installed one. The user would need to uninstall first and lose app data.
- Signature note: apksigner verify showed scheme v3 true, v1 and v2 false. That is expected for minSdk 29 builds with this tool version, and Android 9+ accepts v3. Not yet confirmed on the user's phone.

## 5. Install on a phone

Copy CutRoom.apk to the phone, allow "install unknown apps" for the file manager, tap the file. For ADB: `adb install -r CutRoom.apk`.

## 6. Web-only run

See INVENTORY.md. Serve `android/app/assets` with any static server and open `index.html` in Chrome. Export saving to the gallery only works in the APK (it uses the native bridge). In the browser the export is a download link.

## 7. Rebuilding the asset library (optional)

See AUDIO_AND_ASSET_PIPELINE.md.
