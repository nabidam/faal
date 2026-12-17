# Importing fal texts from Android apps

> **Read [DECISION.md](DECISION.md) first.** That is the conclusion: which corpus the site is
> built on and why. This document is the extraction record — how each app was read, and how
> to read the next one.

The historical appendix we recovered gives 241 texts for 495 ghazals, and 45 of those 241
are damaged (see [DATA.md §4](DATA.md)). The remaining texts were to come from the Meikade
app (می‌کده), whose texts the owner read and judged good enough — and then sixteen apps were
read to check that decision. This document is the extraction record: how each app was opened,
what it held, and how to open the next one. **The emulator was unnecessary every time** —
Meikade serves an open directory, and every other corpus sits inside the package (see §2 for
the one exception). The emulator route survives at §4 for the day a payload really is
server-side only.

**Rights.** The owner reports the app carries no license notice. No license is not
permission, and the app's compilation belongs to whoever built it, so:

- the raw dump never enters git (`.gitignore` → `data/import/`);
- an imported text is labelled `source: imported` in the record — never `recovered`;
- `provenance.faal` says where it came from, so a later decision to drop the import is a
  one-line filter on that field;
- nothing from the import ships on the public site until the owner says so.

This is a deliberate departure from the earlier "recover it from the source or write it"
rule. The record of the change is here, not in a commit message nobody reads.

## 1. What worked: the open offline directory

`https://meikade.com/offlines/` is an Apache directory listing with one pack per poet and per
category: `poet_<id>.sqlite.gz`, `poet_<id>-cat_<id>.sqlite.gz` (475 files). Hafez is poet
**2** — `poet_2.sqlite.gz`, 341 KB.

The `.gz` suffix is a lie: the file is Qt's `qCompress` container — a big-endian `uint32`
holding the decompressed size, then a plain zlib stream. The app's own
[`meikadeofflinemanager.cpp`](https://github.com/Aseman-Land/Meikade/blob/master/cpp/meikadeofflinemanager.cpp)
(moveTables / `qUncompress`) shows it. 341 KB on the wire, 999 KB as SQLite.

Schema, and where the fal texts live:

| table | rows | |
| --- | --- | --- |
| `poet` | 1 | حافظ, description, wikipedia link |
| `cat` | 7 | غزلیات، قطعات، رباعیات، قصاید، منتسب، فال حافظ، پراکنده |
| `poem` | 595 | `title`, `url`, **`phrase`** ← the fal text |
| `verse` | 9 502 | `poem_id`, `vorder`, `position` (0 = right hemistich), `text` |

`poem.phrase` is the whole fal: 495 of the 495 غزلیات rows carry one, 44–396 chars, median
255. The `فال حافظ` category (id 10001) is empty — the readings live on the poems, not there.

**Order is the same as Ganjoor's**: Meikade ghazal *n* and `data/hafez.json` ghazal *n* open
with the same hemistich, 495 times. Ten of those comparisons differ only in spelling
variants (`المنةلله` / `المنهلله`، `مشکریست` / `مشکریاست`), so no realignment is needed and
`order` is the join key.

Result of `python3 scripts/import-meykade.py`: **493 usable texts**, two placeholders
(`ghazals 452, 460` → «تعبیر : برای این غزل هنوز تعبیری ثبت نشده !»).

## 2. Sixteen apps, five corpora

`make fal-apks` rebuilds every extract, `make fal-sources` prints the numbers, and
[DECISION.md](DECISION.md) explains the choice made from them. The full table is there; this
is what the apps turned out to be.

**The compilation** — one text, seven packages, **two typings**:

| app | where | texts | note |
| --- | --- | --- | --- |
| meikade | `poem.phrase` in the offline pack (§1) | 493 | the base |
| com.pasargad.falh_1 | `assets/ghazalhafez.db` | 493 | second typing |
| com.miroslove.falejame | `assets/Fortune.db` → `Hafez_table` | 491 | = Pasargad, byte for byte |
| net.kurdsofts.falhafez | `assets/hafez_corpus.json` | 495 | expanded edition; fills 452/460 |
| com.applover.hafez | `assets/fal.db` → `tbl_fal` | 378 | = Meikade, abridged |
| com.mohssenteck.pishgo | `assets/fal.db` → `tbl_Hafez` | 378 | = applover |
| com.star.falehafez | `assets/hfz.db` → `Hafez` | 382 | = applover + 4 |

The abridged three are a rounding of the same text: 363 of 378 records are identical to
Meikade. kurdsofts is the same lineage expanded (66 records identical, the rest longer) and
is the only copy of it that has a reading for ghazals 452 and 460.

**Independent witnesses**:

| app | where | texts | shape |
| --- | --- | --- | --- |
| com.ghazalvonlimburg.hafez | `Poetry.interpretation` joined to `Misra` | 494 | 1 ¶, 155 chars, second person singular |
| com.farnood.hafezfall_47 | `qazals.tafaaol` | 495 | 6 ¶, keyed by intent |
| recovered scan | archive.org OCR | 241 | 1 ¶, «ای صاحب فال» (393 in the print) |

**No corpus, and why** — each one is a result, not a gap:

| app | finding |
| --- | --- |
| com.appcreater.faal_15, faalehafez_4 | 200 readings in `R.string.faalN`, **no ghazal attached**; 160 shared between the two; the app shows one at random |
| air.com.arsnetworks.poems.hafez | divan only: 59 519 poems, `omen` is 9 819 hemistiches, not readings. The database is obfuscated as `codepoint + 0x20` |
| kurdsofts.net.divanehafez | divan player; has the «تعبیر:» label and no interpretation text |
| ir.fallhafez.cafeapps, xyz.zanasoft.poem_hafez | Flutter; no corpus bundled, no Persian strings in `libapp.so` — served at runtime |
| ir.mrfazl.eghbal_12 | 494 faals for **Eghbal Lahori**, not Hafez |
| org.crcis.hafiz_2005 | 27 MB SQLCipher database; key is not a literal in `libapp.so` |

Mixing corpora by ghazal number gives a divan where ghazal 5 speaks like a manuscript and
ghazal 300 speaks like a phone app. So we do not mix: one corpus is published, the rest are
witnesses.

## 3. Rights, again

The code is GPLv3, the data pack is not covered by that licence, and the app's texts are
almost certainly a modern compilation of the same fal tradition that taktemp/alamto publish.
An imported text is therefore recorded as `source: imported` with
`provenance: meikade-5.1.1`, never as `recovered`. If the import is ever dropped, it is one
filter on that field. The pack itself is never committed (`data/import/` is ignored), only
the normalised extract and the sha256 that reproduces it.

## 4. If the directory disappears: the emulator route

| | |
| --- | --- |
| adb | `/usr/bin/adb` |
| SDK | `~/Android/sdk` (platform-tools, emulator, cmdline-tools, apkanalyzer) |
| AVDs | `phoneA`, `phoneB` — both `google_apis/x86_64`, Android 15, rootable |
| KVM | available (`/dev/kvm`), 32 cores, 31 GB RAM |

The `google_apis` image matters: `adb root` works on it, and fails on the
`google_apis_playstore` image. That is the whole reason those AVDs are the right ones.

```bash
export PATH="$HOME/Android/sdk/platform-tools:$HOME/Android/sdk/emulator:$PATH"
```

### 4.1 Get the APK (no root needed, from the owner's phone)

`pm path` returns a path under `/data/app/…`, which is world-readable, so the base APK can
be pulled from a stock phone.

```bash
adb devices                                  # phone must be authorised
adb shell pm list packages | grep -i meyk   # find the package name
adb shell pm path <pkg>                     # -> /data/app/~~xx==/<pkg>-xx==/base.apk
adb pull /data/app/~~xx==/<pkg>-xx==/base.apk ~/meykade/base.apk
```

Split installs (`split_config.*.apk`) come back as several lines from `pm path`; pull them
all into the same directory.

### 4.2 Read the APK before booting anything

Half the time the library is already inside, which makes the emulator unnecessary:

```bash
unzip -l ~/meykade/base.apk | sed -n '1,60p'
unzip -l ~/meykade/base.apk | grep -Ei 'assets|\.db|\.json|\.sqlite|\.zip|\.txt'
apkanalyzer manifest print ~/meykade/base.apk | head -40
apkanalyzer files list ~/meykade/base.apk | grep -i assets
```

If a `.zip`/`.db` inside `assets/` turns out to be the offline library, extract it and skip
to §5. The app also has an *online* library, so expect the real payload to arrive at
runtime — then continue.

### 4.3 Boot the emulator and install

```bash
emulator -avd phoneA -writable-system -no-snapshot &
adb wait-for-device
adb shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 1; done'
adb install -r ~/meykade/base.apk
```

If install fails with `INSTALL_FAILED_NO_MATCHING_ABIS`, the app ships only arm64 native
libraries; use the arm64 image (`system-images;android-35;google_apis;arm64-v8a`) — slow
under emulation, but it runs.

### 4.4 Download the library inside the app

Two options:

- drive the UI by hand in the emulator window (drop `-no-window`);
- drive it blind: `adb shell input tap X Y` / `input swipe`, with
  `adb exec-out screencap -p > shot.png` between steps to see where you are.

Then take the device offline before extracting, so nothing syncs mid-pull.

### 4.5 Pull the app's private storage (root)

```bash
adb root                      # must print "restarting adbd as root"
adb shell id                  # uid=0
adb shell 'ls -lR /data/data/<pkg>' > ~/meykade/tree.txt
adb shell 'du -ah /data/data/<pkg> | sort -h | tail -30'
adb shell 'tar -cf - /data/data/<pkg>' | tar -xf - -C ~/meykade/
```

Look for `files/`, `databases/`, `shared_prefs/`, or a cache directory with the library.
A `SQLite` file is the best case (`sqlite3 dump.db '.tables'`); a `.zip` or `.json` next.

`allowBackup` is a fallback that needs no root at all:

```bash
adb shell dumpsys package <pkg> | grep -i allowBackup
adb backup -f ~/meykade/app.ab <pkg>   # then: dd if=app.ab bs=24 skip=1 | zlib-flate -uncompress
```

### 4.6 If the payload is server-side only

Capture the traffic instead of the storage:

```bash
mitmproxy -p 8080            # on the host
adb shell settings put global http_proxy 10.0.2.2:8080
```

Android 7+ ignores user CAs for app traffic, so either install the mitmproxy CA as a system
certificate (`adb remount` after `-writable-system`, push to `/system/etc/security/cacerts/`)
or, if the app pins, hook it with Frida. Whatever the API returns is what we want; the app
is only a courier.

## 5. Turning the extract into records

`scripts/import-meykade.py` does exactly this and nothing more:

1. download the pack (or take a local copy), check the 4-byte size, inflate it;
2. read `poem.phrase` for `cat_id = 24`, in `id` order;
3. verify the order: the first hemistich of Meikade ghazal *n* must equal Ganjoor's ghazal *n*
   letter for letter. Ten pairs differ in spelling (`المنةلله`/`المنهلله`، `مشکریست`/`مشکریاست`)
   and are reported, not fatal — an index shift would be;
4. normalise orthography only: `ي/ك`, `...`→`…`, ASCII `?`→`؟`, `می`/`ها`/`تر` ZWNJ,
   `رشته ی`→`رشتهٔ`, `بزودی`→`به‌زودی`, spacing before punctuation;
5. write `data/import/meikade-hafez.json`: 493 entries with `order`, `poem_id`, `title`,
   `text`, `source: imported`, `provenance: meikade-5.1.1`, plus the pack's sha256.

Nothing is published until a human reads it, same rule as the recovered texts. The merge
into `data/faal.json` is `scripts/faal-edit.py`, which labels an imported record
`source: imported` for ever.

## 6. Adding another app

The owner has more APKs to look at, so the pipeline is source-per-file, and nothing merges
until the comparison is on the table.

**Where to put an APK:** `~/meykade/incoming/`. **Never** in the repo — `assets/` is rsynced
to the live site by `make deploy`, and a 32 MB zip there would be served at
`https://faal.navidam.ir/assets/…`. `.gitignore` now blocks `assets/*.zip` and `*.apk` as a
second line of defence.

**What a source file must look like** — `data/import/<slug>.json`:

```json
{
  "source": "appname-version",
  "pack_url": "https://… (if it came from one)",
  "pack_sha256": "…",
  "ghazals": 495,
  "with_text": 493,
  "placeholder": [452, 460],
  "order_mismatch": [],
  "entries": [
    { "order": 1, "poem_id": 2130, "title": "غزل شمارهٔ ۱",
      "text": "…", "source": "imported", "provenance": "appname-version" }
  ]
}
```

`order` is the Ganjoor ghazal number, and every importer must **prove** it: compare the
poem's first hemistich with `data/hafez.json` ghazal *order* and refuse to write the file if
the alignment is wrong. That check is the difference between a dataset and 495 random texts.

**What to look for in a new app**, in this order — each step may end the work early:

1. open directory or a plain API, like Meikade's `/offlines/`: no emulator, no risk;
2. an APK asset (`.db`, `.json`, `.zip`, Qt `.rcc`) that already holds the fal texts:
   `unzip -l`, then `strings`/`sqlite3`;
3. an offline pack that is compressed or serialised: find the reader in the source (GPL apps
   usually publish it) rather than guessing the format;
4. only then the emulator, and only for the app's private storage.

**Then compare, don't merge.** `make fal-sources` puts every corpus side by side — and
`make fal-gather` inverts the data into one record per ghazal, with every source's reading
and identical copies collapsed, which is the file to hand to a reviewer or a model
(`data/import/by-ghazal.json`, `--md 1 25` for a dossier, `--html` for a page): coverage of
the 495, voice (does it open with «ای صاحب فال»، does it say «شما»), and whether two apps
carry identical texts at the same ghazal number — which tells us they share an ancestor
corpus and settles the provenance question no licence screen would. The finding so far:
seven packages, two typings, three unrelated witnesses (§2).

**What each adapter does** (`scripts/import-apks.py`, one function per shape):

- a SQLite table with the poem and the reading in two columns → match by مطلع, cache by
  `order` (`SQL_SOURCES`);
- the same, with the poem in another table (`hafezfall` reads the first couplet from
  `qazal_items`);
- a JSON file in `assets/` (`kurdsofts`);
- string resources (`appcreater`, via `aapt2 dump resources` — no Java on this host, so
  `apkanalyzer` is out);
- a corpus that is not there: the adapter still writes a survey row with the reason
  (`no-fal`, `not-hafez`, `remote`, `encrypted`, `unordered-pool`). A negative result is part
  of the record.

## 7. What "clean and complete" then means

- 495 ghazals, each with one reviewed text — 493 from Meikade, proofread against Pasargad's
  second typing, and 452/460 from kurdsofts' expanded edition of the same compilation (all
  three other copies ship the «هنوز تعبیری ثبت نشده» marker there);
- one voice across the divan, which is why only one corpus is published;
- every record says `recovered`, `imported` or `authored`, and when it was reviewed;
- `make fal-status` shows zero gaps.

The 45 damaged recovered texts are no longer on the critical path: they concern a corpus that
is not published. They stay in `data/faal.json` as the historical layer.
