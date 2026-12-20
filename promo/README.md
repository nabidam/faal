# «شب یلدا و فالِ حافظش» — پروژهٔ HyperFrames

ویدیوی معرفی عمودی ۹:۱۶ (۱۰۸۰×۱۹۲۰، ۳۰ فریم بر ثانیه، ۴۶٫۰ ثانیه) برای وب‌اپلیکیشن **فال حافظ** (`https://faal.navidam.ir/`)، بازطراحی‌شده با حال‌وهوای **شب یلدا**.

تمام تصاویر اپلیکیشن، ویدیوی باز شدن دیوان و کارت‌های استوری مستقیماً از خروجی واقعی اپلیکیشن و مسترهای اصلی پروژه تهیه شده‌اند و هیچ تغییری در سورس‌کد اپلیکیشن (`client/` یا `server/`) داده نشده است.

## ساختار فایل‌ها

```text
promo/
├── index.html                        # ترکیب اصلی ۴۶ ثانیه‌ای، متغیرهای قابل ویرایش و لایه‌های صدا
├── SPEC.md                           # بریف فنی کارگردانی
├── NARRATION_GUIDE.md                # راهنمای دقیق زمان‌بندی نریشن شب یلدا، مکث‌ها و افکت‌ها
├── REVIEW.md                         # گزارش بازبینی کیفی
├── compositions/
│   ├── scene-01-hook.html            # ۰.۰–۵.۲ ثانیه: نویز دیجیتال → سکوت و «شب یلدا و فالِ حافظش»
│   ├── scene-02-invitation.html      # ۵.۲–۱۱.۸ ثانیه: دیوان بسته، «اگر دیوان حافظ کنارت نیست...» + آدرس سایت
│   ├── scene-03-experience.html      # ۱۱.۸–۲۱.۸ ثانیه: لمس صفحه و باز شدن واقعی دیوان («تفألی به حضرت حافظ بزن»)
│   ├── scene-04-discovery.html       # ۲۱.۸–۳۰.۸ ثانیه: غزل شمارهٔ ۳۱ و تعبیر واقعی در اپ
│   ├── scene-05-share.html           # ۳۰.۸–۳۸.۸ ثانیه: پنجرهٔ اشتراک‌گذاری و ۴ قالب واقعی استوری
│   └── scene-06-ending.html          # ۳۸.۸–۴۶.۰ ثانیه: تبریک یلدا، فراخوان، آدرس، منبع اشعار حافظ و اعتبار سه‌تار
├── assets/
│   ├── audio/
│   │   ├── sfx-digital-noise.wav     # خش‌خش نرم اسکرول دیجیتال
│   │   ├── sfx-silence-drop.wav      # افت نرم و مخملی به سکوت
│   │   ├── sfx-soft-swell.wav        # موج ملایم هوا هنگام نمایان شدن کتاب
│   │   ├── sfx-tap.wav               # صدای لطیف لمس جلد چرمی
│   │   ├── book-open-sfx.wav         # صدای واقعی باز شدن دیوان و ورق خوردن (از مسترهای اصلی)
│   │   ├── sfx-zoom-swell.wav        # اوج آرام زوم (برگرفته از third.mp4)
│   │   ├── sfx-whoosh-paper.wav      # سُر خوردن آرام کاغذ هنگام ورود به صفحهٔ غزل
│   │   ├── sfx-page-turn.wav         # صدای لطیف ورق زدن به «تعبیر غزل»
│   │   ├── sfx-sheet-rise.wav        # بالا آمدن نرم پنجرهٔ اشتراک‌گذاری
│   │   ├── sfx-card-1..4.wav         # ۴ صدای متمایز و لطیف سُر خوردن کارت‌های قالب
│   │   ├── sfx-ending-settle.wav     # فرود آرام و گرم پایانی
│   │   ├── narration-placeholder.wav # فایل صوتی خام ۴۶ ثانیه‌ای (جایگزین با نریشن خودتان)
│   │   ├── narration-mixed.wav       # نریشن پاک‌سازی‌شده و تراز‌شده (ترک ۳)
│   │   ├── setar-alireza-full.mp3    # مستر کامل سه‌تار علیرضا فرخزادی (Freesound #256120)
│   │   └── setar-alireza-bed.wav     # بستر سه‌تار، آمادهٔ میکس: +۴ dB نسبت به نسخهٔ پیشین (ترک ۴)
│   ├── fonts/                        # Vazirmatn، Lalezar، Mirza (محلی، بدون CDN)
│   ├── img/favicon.svg               # نشان رسمی هشت‌پر فال حافظ
│   ├── vendor/gsap.min.js            # نسخهٔ محلی GSAP
│   └── media/                        # تصاویر و ویدیوهای واقعی اپلیکیشن و ۴ کارت استوری
└── renders/
    ├── faal-promo-final.mp4          # خروجی کامل (شامل تمام SFX + نریشن + بستر سه‌تار)
    ├── faal-promo-no-narration.mp4   # خروجی بدون نریشن (از نسخهٔ پیش از تغییر تیتر و اعتبارها — کهنه)
    └── faal-end-card.png             # فریم پایانی تمیز ۱۰۸۰×۱۹۲۰: بدون خط طلایی، «همین امشب...»، منبع و اعتبار سه‌تار
```

## جایگزینی نریشن و رندر مجدد

۱. صدای خود را مطابق [NARRATION_GUIDE.md](NARRATION_GUIDE.md) ضبط و در مسیر زیر جایگزین کنید:

```text
promo/assets/audio/narration-placeholder.wav
```

۲. موسیقی پس‌زمینه از قبل وصل است: تگ `<audio id="music-bed">` در `index.html` به `assets/audio/setar-alireza-bed.wav` اشاره می‌کند و روی `data-volume="1"` است. اگر بستر سه‌تار را دوباره ساختی، بلندی‌اش را با `ffmpeg` و `volumedetect` بسنج؛ نسخهٔ فعلی حدود `-16.8 LUFS` و سقف `-1 dB` دارد و در طول گفتار دوک می‌شود. برای تغییر شنیداری، gain را روی خود فایل بزن، نه با `data-volume` (سقفش ۱ است).

۳. بررسی و رندر نهایی:

```bash
cd promo
node /home/navid/.config/opencode/skills/hyperframes/scripts/plugin-cli.mjs check --safe-zone reels --json
HYPERFRAMES_BROWSER_PATH=/home/navid/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell \
  node /home/navid/.config/opencode/skills/hyperframes/scripts/plugin-cli.mjs render --output renders/faal-promo-final.mp4 --fps 30
```

## اعتبار موسیقی (CC BY 3.0)

موسیقی سه‌تار استفاده‌شده در نسخهٔ نهایی:
- **اجرا:** Alireza Farrokhzadi (`sonsbcnintercultural` در Freesound، شناسهٔ `256120`)
- **مجوز:** Creative Commons Attribution 3.0 (CC BY 3.0)
- **پیشنهاد برای کپشن پست/ریلز:**
  `موسیقی سه‌تار: Alireza Farrokhzadi (Freesound, CC BY 3.0)`
- **روی تصویر:** در نمای پایانی، زیر خط منبع اشعار، خط `سه‌تار: Alireza Farrokhzadi · CC BY 3.0` با ۲۸ پیکسل از ثانیهٔ ۴۰٫۹ تا پایان ویدیو خوانده می‌شود (متغیر `music_credit` در `index.html`).

اشعار حافظ در مالکیت عمومی (Public Domain) است و در نمای پایانی فقط با یک خط ارجاع داده شده است: «اشعار از دیوان حافظ شیرازی».
