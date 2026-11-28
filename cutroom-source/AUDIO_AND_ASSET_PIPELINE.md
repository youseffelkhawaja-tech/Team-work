# Audio and asset pipeline (what is known, what is missing)

## Fully scripted (in tools/asset-generators/)
- `kdl.sh <slug>`: downloads a Kenney pack through Kenney's own free download flow (cookie, Referer, then `/download-link/<hex of assets/slug>`). Used for interface-sounds, impact-sounds, digital-audio, ui-audio, sci-fi-sounds, music-jingles. Packs were unzipped to folders named `x_<slug>/` (the unzip command itself was not saved).
- `mk_audio.py`: builds all 129 sound effects and 12 music tracks and writes the audio part of manifest.json. Its ONLY ffmpeg command, run for every file, is:
  `ffmpeg -loglevel error -y -i SRC -t MAXSECONDS -ac CHANNELS -ar 32000 -c:a libvorbis -b:a BITRATE DST.ogg`
  SFX: mono, 56k, trimmed to 1.5 to 6 s depending on category. Music: stereo, 64k, trimmed to 75 s. It also has the exact list of source files per pack.
- `gen_vid.py`: generates the 16 video loops with numpy and pipes raw frames to ffmpeg (libx264, yuv420p, crf 28 to 30, preset slow, +faststart, no audio, 360x640 24 fps, 4 s). `gen_tr.py` made alpha WebM transition cards (libvpx-vp9 yuva420p). Those did not render in Chrome and are not in the app.
- `oga.py`: reads OpenGameArt pages and prints license, title, author and file names, to confirm CC0 before use.

## Missing or unknown (not saved, cannot be reproduced exactly)
1. How the source audio files in `/tmp/lib/mus/` were downloaded (OpenGameArt direct file links, probably with curl). The file names are in mk_audio.py and the page URLs are in manifest.json, so they can be re-downloaded by hand.
2. How the Swishes Sound Pack and the Air whoosh were extracted from their zips into `swishes/` and `mus/`.
3. The unzip commands for the Kenney packs (see above).
4. How the 11 font files were downloaded and renamed (source is github.com/google/fonts/tree/main/ofl/<name>; variable fonts for Cairo, Tajawal etc. were saved as `<name>.ttf`; exact commands were not kept). One font (Permanent Marker) failed to download and was dropped.
5. No other ffmpeg audio edits exist. I earlier reported "one-off ffmpeg commands not saved". More precisely: all ffmpeg audio conversion is in mk_audio.py. What is lost is the download and unzip steps. No loudness normalisation, no fades, no loop-point editing were applied by us ("loop edit" in one track name is the original author's file).
6. The built library in `android/app/assets/lib/` is the authoritative output. Rebuilding it is not necessary.
