# INSTINCT_LOG

Record of work executed by Instinct: what was done, what came back, what is still open. Append only.

## Entry format

```
### YYYY-MM-DD HH:MM - short title
- Task: (T-###)
- Did:
- Result:
- Evidence: (link or file)
- Left open:
```

## Entries

### 2026-11-28 02:20 - Repository skeleton created
- Task: T-000 (setup)
- Did: Created the starter file set in this repository after the owner confirmed the repository should be private.
- Result: Files created and verified present.
- Evidence: repository file list.
- Left open: Content to be filled by the owners.

### 2026-11-28 02:56 - CutRoom source intake
- Task: Source Intake & Verification
- Did: Committed the readable source files under `cutroom-source/` (INVENTORY.md, BUILD_GUIDE.md, AUDIO_AND_ASSET_PIPELINE.md, android/build.sh, android/app/AndroidManifest.xml, android/app/src/com/cutroom/app/MainActivity.java, web/app.js, web/body.html, web/style.css, web/assemble.py), plus the inbox bridge files and a README_ASSETS.md note.
- Result: All ten source files match their originals in the zip by SHA-256. The zip itself is not in the repo: GitHub's web upload commit fails in this browser and a binary cannot go through the text editor.
- Evidence: https://github.com/youseffelkhawaja-tech/Team-work/tree/main/cutroom-source
- Left open: binary assets exist only in CutRoom-source-v2.zip, SHA-256 2bfbc43f19467ef4e197185217d3b39db30b0ee672e2cf9be5b163c6aac1beca.
