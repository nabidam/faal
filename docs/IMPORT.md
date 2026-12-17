# Importing fal texts from the Meykade Android app

The historical appendix we recovered gives 241 texts for 495 ghazals, and 45 of those 241
are damaged (see [DATA.md §4](DATA.md)). The owner decided the remaining 254 fal texts
should come from the Meykade app (می‌کده), whose texts they read and judged good enough.
This document is the extraction plan.

**Rights.** The owner reports the app carries no license notice. No license is not
permission, and the app's compilation belongs to whoever built it, so:

- the raw dump never enters git (`.gitignore` → `data/import/`);
- an imported text is labelled `source: imported` in the record — never `recovered`;
- `provenance.faal` says where it came from, so a later decision to drop the import is a
  one-line filter on that field;
- nothing from the import ships on the public site until the owner says so.

This is a deliberate departure from the earlier "recover it from the source or write it"
rule. The record of the change is here, not in a commit message nobody reads.

## 0. Tooling that is already on this machine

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

## 1. Get the APK (no root needed, from the owner's phone)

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

## 2. Read the APK before booting anything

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

## 3. Boot the emulator and install

```bash
emulator -avd phoneA -writable-system -no-snapshot &
adb wait-for-device
adb shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 1; done'
adb install -r ~/meykade/base.apk
```

If install fails with `INSTALL_FAILED_NO_MATCHING_ABIS`, the app ships only arm64 native
libraries; use the arm64 image (`system-images;android-35;google_apis;arm64-v8a`) — slow
under emulation, but it runs.

## 4. Download the Hafez library inside the app

Two options:

- drive the UI by hand in the emulator window (drop `-no-window`);
- drive it blind: `adb shell input tap X Y` / `input swipe`, with
  `adb exec-out screencap -p > shot.png` between steps to see where you are.

Then take the device offline before extracting, so nothing syncs mid-pull.

## 5. Pull the app's private storage (root)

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

## 6. If the payload is server-side only

Capture the traffic instead of the storage:

```bash
mitmproxy -p 8080            # on the host
adb shell settings put global http_proxy 10.0.2.2:8080
```

Android 7+ ignores user CAs for app traffic, so either install the mitmproxy CA as a system
certificate (`adb remount` after `-writable-system`, push to `/system/etc/security/cacerts/`)
or, if the app pins, hook it with Frida. Whatever the API returns is what we want; the app
is only a courier.

## 7. Turn the dump into our records

`scripts/import-meykade.py` (to be written once we see the real shape) does:

1. locate the fal strings in the dump;
2. normalise (`ی/ک`, ZWNJ, Persian digits, «»» → 「،」) with the same helpers as `faal-edit.py`;
3. attach each text to a ghazal: by an explicit number if the app stores one, otherwise by
   the poem's مطلع, otherwise by the editorial order we already trust for 1–30;
4. report overlap with our 241 — an imported text that duplicates a recovered one is not
   new data, and the recovered one wins (it has a page behind it);
5. write `data/faal.json` records with `source: imported`, `reviewed: null`, and
   `provenance.faal: "meykade:<version>"`.

Nothing is published until a human reads it, same rule as the recovered texts.

## 8. What "clean and complete" then means

- 495 ghazals, each with one reviewed text;
- every record says `recovered`, `imported` or `authored` and when it was reviewed;
- the 45 damaged recovered texts are replaced by an imported text where the import is
  complete, and kept with their `note` where it is not;
- `make fal-status` shows zero gaps.
