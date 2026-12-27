# STITCH-WRIGHT

Count every stitch before you cast on.

STITCH-WRIGHT is a knitting design studio that works offline: gauge lab, shaping scheduler, stitch-chart editor, written instructions and yarn stash. It runs in the browser and as an Android app. Your work stays on your device.

[docs/SCOPE.md](docs/SCOPE.md) lists what it does not do and the limits of its numbers.

## Run it

You need Node 22.

```sh
npm ci
npm run dev
```

Build and serve the finished app on port 4173:

```sh
npm run build
npm run preview
```

`npm run build` needs no Python, Java or Gradle. The app starts empty.

## Use it

1. **Gauge Lab**: count stitches and rows on a blocked swatch and save it.
2. **Patterns**: start a pattern with that gauge, then add measurements and shaping lines. Duplicate it from the pattern list to try a variation.
3. **Chart Studio**: paint the chart and fix any row that does not use the stitches on the needle.
4. **Stash**: add yarn lots, then plan a pattern against them.
5. **Menu, Backup**: export a backup. Clearing the browser's site data deletes your work.

Shortcuts are listed under Menu, Help.

### Yarn figures are an ESTIMATE

| Family | Metres per 1000 stitches |
| --- | --- |
| stockinette | 26 |
| garter | 30 |
| rib | 34 |
| cable | 40 |
| lace | 18 |
| colourwork | 34 |

These are average factors. Needle size, yarn weight and tension change the real amount.

## Deploy to Vercel

Import the repository. `vercel.json` sets the build command, output folder and security headers. No environment variables are needed.

## Android app

The workflow "Build and bundle APK" in GitHub Actions builds two APKs and checks the permissions, signature and contents of each:

| APK | Permissions |
| --- | --- |
| `stitch-wright-offline.apk` | none |
| `stitch-wright-sync.apk` | INTERNET |

Download them from [Releases](https://github.com/kennedy-blip/stitch-wright/releases/latest). Each APK has a SHA-256 file beside it. They need Android 6 or later with Android System WebView 111 or later.

Before a release, the workflow installs the APKs on an Android 14 emulator and uses them: touch painting, saving a backup through the system file picker, restoring it, the Back button, a restart, and an unsaved pattern after Android changes its text size and colours.

A push to `main` publishes the version in `package.json` as a tag and a release. To publish again, raise that version.

Without a release key, each run signs with a new debug key. Android then refuses to install a later build over an earlier one: export a backup, uninstall, and install again. To sign every build with the same key, create one, keep a safe copy, and turn it into text:

```sh
keytool -genkeypair -v -keystore release.keystore -alias stitchwright -keyalg RSA -keysize 4096 -validity 10000
base64 -w 0 release.keystore
```

Then add these repository secrets. The first one is the text from the last command:

- `STITCHWRIGHT_KEYSTORE_BASE64`
- `STITCHWRIGHT_KEYSTORE_PASSWORD`
- `STITCHWRIGHT_KEY_ALIAS`
- `STITCHWRIGHT_KEY_PASSWORD`

To build locally, install JDK 17, Gradle 8.11.1 and the Android SDK (platform 34), then run:

```sh
npm ci
npm run build
npx cap sync android
cd android
gradle assembleOfflineRelease assembleSyncRelease
```

## Sync between devices (optional)

Sync needs your own relay. The relay uses only the Python 3.12 standard library and stores encrypted records in SQLite.

```sh
cd relay-py
export STITCHWRIGHT_RELAY_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
export STITCHWRIGHT_RELAY_DB=relay.db
export STITCHWRIGHT_ALLOWED_ORIGINS=https://your-app.example,https://localhost
python3 -m stitchwright_relay.server
```

- The relay listens on `127.0.0.1:8787`. Change this with `STITCHWRIGHT_RELAY_HOST` and `STITCHWRIGHT_RELAY_PORT`.
- Put it behind a reverse proxy with HTTPS. The published app refuses plain `http://` relays.
- `https://localhost` is the origin of the Android app.

In the app, open Menu, Sync. Enter the relay address and token, and use the same workspace id and passphrase on every device. The passphrase never leaves the device and cannot be recovered.

## Tests

| Command | What it checks |
| --- | --- |
| `npm run test:unit` | engine, storage, sync, backup and interface |
| `npm run test:e2e` | the built app in Chromium (run `npx playwright install chromium` once) |
| `npm run parity` | the JavaScript engine against every fixture |
| `npm run parity:python` | both engines against the same fixtures |
| `python3 -m unittest discover -s engine-py/tests` | the Python reference engine |
| `python3 -m unittest discover -s relay-py/tests` | the relay |
| `npm run check:ts` | that the repository holds no TypeScript |
| `npm run audit` | the share of each language in the shipped code |

Run `npm run build` before the end-to-end tests. The Inspector shows "Python parity not run in this build environment" unless `npm run parity:python` ran before the build.

## Layout

| Path | Content |
| --- | --- |
| `src/` | the Svelte app and the JavaScript engine |
| `engine-py/` | the Python reference engine |
| `relay-py/` | the sync relay |
| `fixtures/` | test vectors shared by both engines |
| `android/` | the Capacitor Android project |
| `scripts/` | build, audit and APK checks |
| `tests/`, `e2e/` | unit and browser tests |

Third-party licences are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
