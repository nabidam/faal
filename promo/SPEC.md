# SPEC — «لحظه‌ای با حافظ» (9:16 Social Media Promo)

GOAL:    Make Persian-speaking viewers feel «دلم می‌خواد خودم این تجربه رو امتحان کنم» and visit faal.navidam.ir.
OUTPUT:  HyperFrames, 1080 × 1920 (9:16), 30 fps, H.264 MP4 (+ no-narration deliverable).
TIME:    44.0 s × 30 fps = 1320 frames. Unpaced by music BPM; clocked to the Persian narration script with intentional pauses.

LOOK:
  Two grounds, matching client/DESIGN.md:
    - Digital noise world (0.0–2.0 s only): desaturated cool slate #12161d / #1c222d / #2e3746 / #8d99ae with sharp horizontal/vertical motion blur, contrasting sharply with Hafez's warm candlelit world.
    - Night doorway ground: #07060b (ink), #0b0912 (ink-800), #f4eedd (warm ivory text), #cfc6b4 (soft ivory secondary), #e3c078 (restrained antique gold hairline & accents on ink ONLY).
    - Manuscript paper ground: supplied authentic page-still.jpg (#e4d7bd measured base) + real live app renders of Ghazal #31 and its faal.
  Typography (all SIL OFL 1.1 bundled locally in assets/fonts/):
    - Display / CTA: Lalezar 400 — 68 px hero CTA, 58 px hook/section headings, RTL, zero tracking.
    - Body / Poetic Lines: Vazirmatn 300/400 — 42–52 px, line-height 1.75, RTL, ZWNJ preserved, Persian digits.
    - Verse (inside real app captures): Mirza 400 — authentic app typesetting.
    - URL: Vazirmatn 400 Latin — 34 px, dir="ltr", #e3c078.
  Light & depth:
    - Natural dark wood candlelit vignette on book-poster.jpg (no fake glowing orbs).
    - Real app Story card drop shadow: 0 32px 72px rgba(0, 0, 0, 0.65).
    - Film grain: restrained static SVG noise overlay at 2.5% opacity (never distracting over text).

OBJECTS:
  - Abstracted digital distraction fragments (Scene 01 only): minimalist muted slate pill/line blocks scrolling rapidly past frame (zero fake app UI, zero readable Latin spam).
  - Real closed Divan of Hafez: authentic book-poster.jpg upscaled cleanly to 1080×1920.
  - Real book-opening sequence: master clips first.mp4 + second.mp4 + third.mp4 joined cleanly at 1080×1920, 30 fps (trimmed of dead holds, keeping full cinematic pace).
  - Real Ghazal #31 reading screen: live Playwright capture at 1080×1920 (360×640 @ 3× DPR) showing authentic corner sprays, Lalezar number, Mirza couplets, and «تعبیر فال» footer.
  - Real Faal interpretation screen: live Playwright capture of Ghazal #31 «تعبیر فال» page.
  - Real Share Sheet dialog: live Playwright capture of «ساخت تصویر» modal showing content modes & template selector.
  - Real 1080×1920 exported Story cards: heritage («میراث»), midnight («نیمه‌شب»), celestial («آسمانی»), garden-a («باغ سرو»), generated directly by the app's own canvas renderer.
  - Brand mark: official 8-pointed gold geometric star from client/public/assets/img/favicon.svg.

MOTION:
  - enter:  expo.out (0.45–0.65 s), word/line gentle defocus blur(8px → 0) + opacity 0 → 1; minimal Y lift (≤12 px) where appropriate.
  - move:   power3.out (0.4–0.65 s) for Story cards and phone frame settles.
  - exit:   power3.in (0.2–0.32 s), 40–50% shorter than entrances, blur(6px) fade.
  - camera: power1.inOut for stately slow push-in (scale 1.0 → 1.09 on closed book, 1.0 → 1.05 on Ghazal).
  - Landed titles stay dead still until they exit.
  - Maximum text inside mobile-safe zone: x 120–888 px (Reels right rail clear), y 288–1248 px for primary copy.

SHOTS:
  01  f0000–f0144  (0.0–4.8 s)   Hook & Silence
      0.0–1.8 s: fast vertical scrolling abstract slate notification/feed bands (stops scroll on frame 0).
      1.8–2.2 s: sharp brake + dip cut into pure #07060b ink silence.
      2.2–4.8 s: «گاهی فقط باید مکث کرد...» blurs in word by word, 64px gold hairline draws beneath, dead still hold.
      Sound: optional subtle silence drop (room for narration: «توی این همه شلوغی... گاهی فقط باید مکث کرد.»).

  02  f0144–f0318  (4.8–10.6 s)  The Invitation
      Full-bleed closed Divan (book-poster.jpg), slow push-in 1.0 → 1.095.
      Top dark-wood band: «و با حافظ، هم‌صحبت شد...» enters at 5.2 s, holds still, exits 10.1 s.
      Sound: quiet atmosphere (narration: «نیت کرد... و دیوان حافظ رو گشود.»).

  03  f0318–f0618  (10.6–20.6 s) The Experience (Hero Showcase)
      10.6–11.35 s: match-cut on closed book + restrained circular touch pulse at cover center + «نیت کن...».
      11.35–20.6 s: full master book-opening sequence (book-open-master.mp4: cover opens, pages flutter, dive into right page, zoom to manuscript still).
      Upper-band caption «نیت کن...» (10.7–12.5 s), then «دیوان را بگشا» (12.9–15.0 s), clearing completely before zoom fills the frame.
      Sound: authentic book-cover & page-flutter foley extracted from client/media-src/first.mp4 + soft rustle from second.mp4!

  04  f0618–f0894  (20.6–29.8 s) The Discovery
      20.6 s: seamless match cut from video zoom endpoint onto live Ghazal #31 app screen (scaled neatly inside deep #07060b canvas so top headline sits in pure ink negative space).
      20.6–25.3 s: gentle push-in on real Ghazal #31; top headline «غزلی از حافظ...».
      25.3–25.7 s: blur-swap page turn into real «تعبیر فال» screen of Ghazal #31 (same manuscript frame rock steady!).
      25.7–29.8 s: «و تعبیری برای نیت تو» + full clear view of interpretation and app controls.
      Narration: «یک غزل برای تو... و تعبیری برای نیتت.»

  05  f0894–f1104  (29.8–36.8 s) Make It Yours (Story Export)
      29.8–31.8 s: authentic app Share Sheet dialog («ساخت تصویر») slides up cleanly. Top headline: «فال خودت را بساز...».
      31.8–36.8 s: sequence of 4 REAL 1080×1920 exported Story PNGs (heritage → midnight → celestial → garden-a) fanning/cycling in with tactile shadows. Top headline shifts at 33.1 s: «و با دیگران به اشتراک بگذار».
      Narration: «حالا می‌تونی فال خودت رو بسازی... و با دیگران به اشتراک بذاری.»

  06  f1104–f1320  (36.8–44.0 s) Final Invitation & Hold
      Darkened closed Divan backdrop settling back to stillness (scale 1.08 → 1.02).
      Official 8-pointed gold star mark (favicon.svg) + «فالت رو از حافظ بگیر» (Lalezar 72px) + gold hairline + «تجربه‌اش کن» + «faal.navidam.ir».
      Source & credit lines under the URL pill (Vazirmatn 300, 28px, #a89f8f): «اشعار از دیوان حافظ شیرازی» and «سه‌تار: Alireza Farrokhzadi · CC BY 3.0» (the setar is CC BY 3.0, so the credit is part of the deliverable, not a caption extra).
      All elements landed by 39.2 s → dead still hold 4.8 s for easy reading.
      Narration: «فالت رو از حافظ بگیر... شاید این بار، نوبت تو باشه.»

BANNED:
  - Generic AI Persian ornaments or glowing particle showers.
  - Heavy purple/blue/neon gradients or glass cards on the Hafez world.
  - Fake or redrawn app UI screens.
  - Text covering the book medallion or animated pages.
  - Bouncy springs, spin transitions, pulsing/breathing loops on titles.
  - Inline styles violating clean editable HyperFrames markup.
  - Copyrighted commercial music.
  - Broken Persian letter joining, LTR punctuation bugs, or Latin digits inside Persian text.

QA:
  - f0000 (0.0 s): abstract digital noise immediately visible — NOT black.
  - f0090 (3.0 s): «گاهی فقط باید مکث کرد...» crisp, RTL, gold hairline, quiet ink.
  - f0210 (7.0 s): closed Divan prominent, caption cleanly in dark wood above medallion.
  - f0380 (12.6 s): authentic book cover lifting open, captions clear of book art.
  - f0510 (17.0 s): camera diving into illuminated manuscript page, uninterrupted.
  - f0690 (23.0 s): real Ghazal #31 legible inside safe zone, headline above on ink.
  - f0810 (27.0 s): real «تعبیر فال» screen legible, page-turn transition crisp.
  - f0930 (31.0 s): real Share Sheet modal visible.
  - f1035 (34.5 s): real exported Story cards (heritage/midnight/celestial/garden-a) cleanly showcased.
  - f1230 (41.0 s): final CTA lockup dead still, star mark, URL `faal.navidam.ir`, strong contrast.
