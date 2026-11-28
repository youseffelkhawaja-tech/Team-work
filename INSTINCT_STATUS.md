# INSTINCT_STATUS.md: CutRoom technical status

Written by Instinct for the Team-work coordination repo. Date: 2026-11-28.
Scope: the current CutRoom video editor app. No secrets, API keys or customer data are in this file.
Nothing in the app was changed to write this report.

## 1. Summary

- CutRoom is a free video editor for Arabic speakers (Arabic RTL UI). It is built as a single-page web app wrapped in a minimal native Android shell. Package `com.cutroom.app`.
- It is not an "AI video editor" in the cloud sense. All editing runs on the phone. There is no backend, no database and no user accounts.
- Latest build: `CutRoom.apk`, 8.9 MB, minSdk 29, targetSdk 33, version 1.0 (versionCode 1).
- **Nothing has been tested on a real Android phone.** All testing was done in desktop Chrome (headless, via Playwright) with a synthetic test video and the user's three reference videos.
- ZoneGrowth: I have no record of it in my memory or workspace. It is not covered here.

## 2. Where the code lives (honest)

- There is **no Git repository** for this code. It exists only in my sandbox workspace. If the sandbox is lost, only the delivered APK survives (the APK contains the full unminified HTML and JS in its assets, so the source is recoverable from it).
- Source paths in my workspace:
  - `/downloads/cr2/app.js` (about 121 KB, the whole editor engine and logic)
  - `/downloads/cr2/body.html` (about 19 KB, UI markup), `/downloads/cr2/style.css` (about 6 KB)
  - `/downloads/cr2/assemble.py` (builds one standalone `index.html` from the three files above)
  - Module sources already spliced into `app.js`: `fx.js`, `tools.js`, `lib.js`, `cmd.js`, `ai.js`, `sfx.js`. Dated backups `app.v3..v6.bak`.
  - `/downloads/apk/app/src/com/cutroom/app/MainActivity.java` (about 10 KB, native shell and bridge)
  - `/downloads/apk/build.sh` (command-line build, no Gradle: aapt2, javac, d8, zipalign, apksigner)
  - `/downloads/apk/app/assets/lib/` (the asset library, about 10 MB)
  - `/downloads/cutfile/` (older hosted-File variant of the editor, v2)
- Older hosted web version (v2, before the pro editor, AI auto-edit and library): https://files.instinct.com/v2kchj93hio3. It needs a trusted tap to export. It is out of date.
- To get the code into Team-work I need either (a) a GitHub write route (the repo exists and is private; I can only push through a browser session, which is currently waiting on a GitHub device-verification code), or (b) the user to receive the files and upload them. Simplest path: I send a zip of `cr2/`, `apk/app/src`, `apk/app/AndroidManifest.xml`, `apk/app/res`, `apk/build.sh` and the asset `manifest.json` (not the 10 MB binary assets, which can be rebuilt or kept in the APK).
- Signing: the APK is signed with a local keystore (`cutroom.keystore`) that lives only in my sandbox. The same keystore must be used for every update so the app updates in place. **Back it up outside the sandbox, or future updates will not install over the current app.** The keystore and its password are intentionally not in this report.

## 3. Technology stack

### Frontend
- Plain HTML, CSS and vanilla JavaScript (ES module). No framework, no bundler, no npm dependencies. Arabic RTL interface.
- Rendering: a single `<canvas>` draws the current frame (video, second video layer, image overlays, text, effects). Playback uses `<video>` elements plus Web Audio.
- Timeline: custom-drawn DOM blocks (clips, video layer 2, texts, subtitles, overlays, effects, audio), drag, trim and snap.
- Undo and redo: JSON snapshots (up to 80).

### Backend
- None. No server, no API of our own, no accounts, no analytics.

### Database and storage
- None. The project lives in memory while the app is open. **There is no project save and load.** Closing the app loses the timeline (known gap, see section 5).
- Only small settings (API key names for optional services) use the native `getPref/setPref` bridge, with `localStorage` as fallback. Keys stay on the phone.

### Android shell
- Single `MainActivity.java` with a `WebView` that serves the bundled assets from an internal local origin. It handles file picking, saving exports to `Movies/CutRoom` through the MediaStore, and a small JS bridge: `getPref/setPref`, `httpGet`, `httpPost`, `download`, plus the older `getKey/setKey`.
- It also serves downloaded files from the cache directory. Only permission declared: `INTERNET`.

### Video processing (all on-device)
- Export: `MediaRecorder` over `canvas.captureStream()` mixed with a Web Audio destination, real-time (export takes as long as the video). Output is WebM or MP4 depending on what the WebView supports. No FFmpeg, no server transcoding.
- Analysis for auto-edit: sampled 32x18 frames for cut detection, colour statistics and motion; audio envelope via `decodeAudioData` for silence and loudness.
- Auto-subtitles: Whisper through transformers.js in the browser (model downloaded on first use, needs internet once), or OpenAI Whisper with the user's own key.
- Optional smart mode: Google Gemini (`gemini-2.5-flash`) with the user's own free key, called from the phone.

## 4. Implemented features (tested in desktop Chrome only)

- Multi-clip timeline, trim, split, reorder, speed (including ramps), keyframes (zoom, position, rotation, opacity), fades, per-clip filters and colour, chroma key, volume.
- Video layer 2 with blend modes (picture-in-picture, overlays), image and sticker overlays with animation, emoji stickers, vector shapes and arrows.
- Text and subtitles with animations (pop, fade, typing, blur-in, zoom, Arabic kashida stretch, word-by-word, counter, glitch, shake), glow, outline, highlighted keywords via `*word*`, text presets, 11 fonts.
- Camera effects: shake, zoom pulse, slow zoom, glitch. Transitions: fade, dip, slides, wipe, circle, zoom, whip left and right, flash, glitch, barn, plus colour-card wipe, circle, bars and slats.
- Effects track (13): flash, glitch, shake, zoom pulse, blur, pixel, VHS, grain, cinema bars, vignette, liquid-glass (approximate), chart and numbers, strobe.
- Audio: music tracks, sound-effect lane, synthesized SFX, ducking under speech, simple voice enhance (EQ and compression).
- Quick tools: cut silences, cut repeats (from subtitles), word-by-word captions, punch-in zooms at loud moments with pop SFX, speed-ramp presets, flash / whoosh / hit at cuts, hook intro, reels from a long video (picks the loudest moments to N seconds, 9:16), split screen, studio-audio preset, fit to length, colour presets, 5 style templates.
- Command box with a local Egyptian-Arabic keyword parser. Optional Gemini mode: smart commands, hook writing, caption fixing, footage understanding from 6 frames.
- AI auto-edit from a reference video: learns shot rhythm, dissolves, colour grade, loudness and speech/music, flash and shake estimate, SFX at cuts and accent colour. Applies them to the raw footage.
- Asset library bundled in the APK (about 10 MB): 129 sound effects, 12 music tracks, 11 fonts, 16 generated loops. Lazy-loaded on use.
- Stock search tab for Pexels and Pixabay using the user's own free keys.

## 5. Incomplete or missing features

- **No project save, load or autosave.** The most important missing feature.
- No real stock footage bundled (licenses of Pexels and Pixabay forbid bundling clips as a library). Only search and download with the user's own key.
- Transparent transition-card videos (alpha WebM) did not render in Chrome and were dropped. Transitions are engine-drawn instead. No 3D flip or cube.
- Not implemented: subject cut-out ("person pops out of frame"), skin smoothing, text on a curved path, real noise removal, speech stretch (fit-to-length is only a speed change), motion tracking, templates beyond the five style presets.
- "Liquid glass", chart and 3D-like effects are approximations, not faithful reproductions.
- Auto-edit style learning is approximate. It does not read the reference's text and cannot copy its motion-graphic objects (logo reveals, orbiting icons).
- Auto-captions word timing is estimated from word length, not true word alignment.
- The in-app chat or upload room idea was declined (needs a server and account).

## 6. Known bugs and technical risks

1. **Untested on a real device.** Performance, memory, WebView codec support, file picking, export saving and the native bridge calls (`download`, `httpGet`, `httpPost`) have only been exercised as code, not on hardware.
2. Export is real-time via `MediaRecorder`. Long videos take as long as their duration, and a backgrounded or locked screen can stall it. Large videos (above about 450 MB) skip audio analysis.
3. Local Whisper needs internet once to fetch its model (40 to 250 MB), runs slowly on low-end phones (the user's phone is a Galaxy A05s) and is untested in the APK.
4. Smart mode (Gemini) and stock search have never run against the real services (no key was available). Request formats come from documentation and memory. The Pexels and Pixabay endpoints are not verified.
5. Memory pressure: video files are held as blob URLs. Many long clips plus 6 or more effects may be slow or crash on 3 to 4 GB phones.
6. Canvas effects that copy the frame (glitch, shake, zoom pulse, pixel, blur) cost CPU each frame and may drop frames on low-end devices.
7. Cut-silence and cut-repeats shift subtitles, texts, overlays, effects and audio by start time. Edge cases (items straddling a cut, video layer 2 items inside a cut range) were not tested thoroughly and may misplace items.
8. The package is signed with a self-made keystore, not Play-Store signed. Android may show "unknown source" install warnings.
9. Update safety depends on keeping the same keystore (see section 2). The signing scheme verified is v3 only (v1 and v2 report false), which is fine for minSdk 29 but should be checked on the actual phone.
10. Arabic text shaping on the canvas uses the system or bundled font. Kashida stretch works by repeating the tatweel character and can look uneven in some fonts.
11. There is no automated test suite. Testing was manual Playwright scripts kept only in `/tmp`.

## 7. Asset licenses

All bundled assets are CC0 or SIL OFL. The full list with per-item pack, license and URL is in `assets/lib/manifest.json` and also inside the app (Library, then Licenses).

| Pack | Content | License | Source |
|---|---|---|---|
| Kenney Interface Sounds, Impact Sounds, Digital Audio, UI Audio, Sci-fi Sounds | click, hit, pop, digital, sci-fi SFX | CC0 1.0 | https://kenney.nl/assets/interface-sounds , /impact-sounds , /digital-audio , /ui-audio , /sci-fi-sounds |
| Kenney Music Jingles | 20 jingles | CC0 1.0 | https://kenney.nl/assets/music-jingles |
| Swishes Sound Pack (qubodup) | whoosh | CC0 1.0 | https://opengameart.org/content/swishes-sound-pack |
| Air whoosh | whoosh | CC0 1.0 | https://opengameart.org/content/air-whoosh |
| OpenGameArt music (12 tracks): Chill lofi inspired loop edit, Funky Hip Hop Lofi Jam (snabisch), happy lofi day, Japanese Lofi HipHop (glitchart), HoliznaCC0 First Snow, HoliznaCC0 Autumn, Keep your dream alive (thunder-hammer), Electronic Music Loop, Ambient Relaxing Loop (isaiah658), Happy Beat, Chill Jazz, Looping Beats | music loops | CC0 1.0 | page URLs in `manifest.json` |
| Cairo, Tajawal, Almarai, Changa, El Messiri, Reem Kufi, Lemonada, Bebas Neue, Anton, Montserrat, Pacifico | fonts | SIL OFL 1.1 | https://github.com/google/fonts/tree/main/ofl/ (per-font folders) |
| 16 video loops (backgrounds and overlays) | generated by CutRoom's own scripts | own work, no third-party material | n/a |
| Shapes, arrows, emoji stickers | drawn in code; emoji use the device's emoji font | own code / system font | n/a |

Notes: CC0 needs no attribution, listed for transparency. The three user reference videos were used only to study techniques. They are not bundled and none of their content or assets was copied. Only the user's own, free-tier API keys are used for optional services.

## 8. Third-party services (all optional, user-supplied keys)

- Google Gemini free tier (`gemini-2.5-flash`): free, limited per minute and per day per project. On the free tier Google may use submitted content to improve its products, so the app warns against private video. Sources: https://ai.google.dev/gemini-api/docs/rate-limits , https://ai.google.dev/gemini-api/docs/pricing
- OpenAI Whisper (user's own paid key, optional, off by default).
- Pexels and Pixabay (user's own free keys, optional).
- Whisper model download (Hugging Face CDN, through transformers.js) on first use of local subtitles.

## 9. Suggested next steps for ChatGPT's review (no changes started)

1. Install the APK on the user's real phone and report crashes, export results and speed.
2. Add project save and load (IndexedDB or JSON file).
3. Replace real-time `MediaRecorder` export with a faster path (WebCodecs, or native `MediaCodec` through the shell).
4. Add a Git repo and a small automated test.
5. Back up the signing keystore outside my sandbox.
