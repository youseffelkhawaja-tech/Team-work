# README_ASSETS

Binary assets are not in this repository. Fonts (`.ttf`), sound effects and music (`.ogg`) and video loops (`.mp4`) cannot be committed here: GitHub's web editor only takes text, and the web upload path failed when this repository was set up.

## Where the full export lives

`CutRoom-source-v2.zip`, 9,054,164 bytes, 245 files.

SHA-256: `2bfbc43f19467ef4e197185217d3b39db30b0ee672e2cf9be5b163c6aac1beca`

The zip is held by Instinct and by the user. It is deliberately not in this repository.

## What is missing from the repo

`android/app/assets/lib/`:

- `manifest.json`: every library item with pack, license and source URL
- `sfx/` and `music/`: the `.ogg` audio library
- `fonts/`: the `.ttf` font set
- `vid/` and `img/`: video loops and images

## How the assets are produced

See `AUDIO_AND_ASSET_PIPELINE.md` for how the audio and video assets were generated, and `tools/lib-license-sources/` in the zip for the Kenney download metadata. The generator scripts (`gen_vid.py`, `mk_audio.py`, `kdl.sh`) are in the zip under `tools/asset-generators/`.

## Reading order

1. `INVENTORY.md`: what is in the export and what each file does
2. `BUILD_GUIDE.md`: how to build the APK, including the keystore warning
3. `AUDIO_AND_ASSET_PIPELINE.md`: the asset pipeline
