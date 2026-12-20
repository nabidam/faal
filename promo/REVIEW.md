# REVIEW — «لحظه‌ای با حافظ»

## Creative calls made
- Built directly from the app's authentic visual world (`#07060b` night ink, `#f4eedd` warm ivory, `#e3c078` antique gold on ink only, authentic manuscript paper).
- Used the **original high-bitrate master clips** (`client/media-src/first.mp4`, `second.mp4`, `third.mp4`) upscaled with `lanczos` to 1080×1920 @ 30 fps (`book-open-master.mp4`, 9.27 s) instead of the compressed web derivative (`doorway.mp4`), giving the book-opening hero sequence full cinematic gravity and detail.
- Extracted the **authentic leather cover & page-flutter foley** from `first.mp4` and soft paper rustle from `second.mp4`, tempo-matched directly to `book-open-master.mp4`.
- Chose **Ghazal #31** (`آن شب قدری که گویند اهل خلوت، امشب است`) from `client/src/fixtures/corpus.json` — its imagery mirrors «لحظه‌ای با حافظ» and its reviewed `faal.text` is concise, hopeful, and clean.
- Captured real 3× DPR screenshots of the running `client/dist/` app (`app-ghazal-31.png`, `app-faal-31.png`, `app-share-sheet.png`) and exported **real 1080×1920 Story PNGs** (`heritage`, `midnight`, `celestial`, `garden-a`) straight from the app's Share Sheet canvas renderer.
- Added an immediate Persian hook card on frame 0 (`توی این همه شلوغی...`) over abstracted cool-slate notification noise so the video stops scrolling before dropping into silence.

## What was checked and measured
- `hyperframes check --safe-zone reels --json`: **0 errors**, runtime clean, layout clean, Reels safe zone clean, **contrast 11/11 passed**, **craft 0 warnings** across 352 samples.
- Visual review via `snapshot --review` (45 frames: beats, seams, phone-width sheet) + targeted re-snapshot of all edited frames (`0.0, 2.75, 10.5, 10.7, 20.6, 22.8, 34.0, 35.8, 40.5, 43.75 s`).
- Fixes applied after first review pass:
  1. Added crisp frame-0 Persian hook phrase (`توی این همه شلوغی...`) to clear `first_frame_empty`.
  2. Changed Scene 02 closed-book move to a slow pull-back (`1.16 → 1.0`) so it lands frame-perfectly on Scene 03 (`1.0`).
  3. Tightened Scene 01 word reveal stagger (`0.12s → 0.075s`) so the pause headline holds dead still longer.
  4. Enlarged Scene 04 real app frame (`612×1088 → 676×1202`) and reduced internal scale (`1.055 → 1.018`) to keep 100% of every Persian glyph unclipped and larger on phones.
  5. Shortened Story template labels (`میراث`, `نیمه‌شب`, `آسمانی`, `باغ سرو`) to clear `line_unread`, and raised fanned card opacity (`0.52 → 0.78`).
  6. Reduced Scene 04 entry veil (`0.92 → 0.45`) for a sharper match-cut pull-back.
  7. Deepened Scene 06 vignette center (`0.56 → 0.72`) for maximum final CTA serenity and contrast.

## What was measured, not heard
- Audio tracks (`book-open-sfx.wav` + `narration-placeholder.wav`) were verified via `ffprobe` / `ffmpeg` loudness stats and waveform activity, **not listened to by ear after final mux**. Please preview the rendered MP4 with headphones before posting.

## Kept warnings (intentional)
- `audio_clip_silent` on `#narration-track`: intentional 44.0 s silent placeholder (`assets/audio/narration-placeholder.wav`) awaiting the owner's Persian voice recording.
- `timeline_track_too_dense` (3 advisory notes on scenes 03/04/05): kept each story scene as one readable sub-composition file rather than fragmenting single beats.
- Asset inline-size warnings (>2 MB PNGs): expected for lossless 1080×1920 app renders; local rendering reads directly from disk with zero loss.

## Weakest shot & future polish
- The setar bed (`assets/audio/setar-alireza-bed.wav`) now sits at about `-16.8 LUFS` integrated (+4 dB over the earlier pass, limited at `-1 dBFS`) and stays ducked under the voice; it rides the openings and the closing hold. Raise the gain on that file if it still reads too low on phone speakers.
- In Scene 05, a real screen recording of tapping between template thumbnails (instead of the static Share Sheet dialog followed by the animated exported cards) would make the interaction feel even more alive if recorded from a phone later.
