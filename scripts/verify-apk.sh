#!/usr/bin/env bash
# Usage: scripts/verify-apk.sh <offline|sync> <file.apk>
# Checks the built APK itself, then records the result in verification-report.json.
set -euo pipefail

variant="${1:-}"
apk="${2:-}"
case "$variant" in
  offline) expected="" ;;
  sync) expected="android.permission.INTERNET" ;;
  *) echo "The variant must be offline or sync." >&2; exit 2 ;;
esac
[ -f "$apk" ] || { echo "No such file: $apk" >&2; exit 2; }

sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[ -n "$sdk" ] || { echo "Set ANDROID_HOME to an Android SDK." >&2; exit 2; }
tools="$(find "$sdk/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -n 1)"
[ -x "$tools/aapt2" ] && [ -x "$tools/apksigner" ] || { echo "aapt2 or apksigner is missing in $sdk/build-tools." >&2; exit 2; }

fail() { echo "FAILED $variant: $1" >&2; exit 1; }

badging="$("$tools/aapt2" dump badging "$apk")"
package="$(sed -n "s/^package: name='\([^']*\)'.*/\1/p" <<<"$badging")"
version="$(sed -n "s/^package:.* versionName='\([^']*\)'.*/\1/p" <<<"$badging")"
[ "$package" = "com.stitchwright.app" ] || fail "the package is $package"

# Both requested and declared permissions count.
permissions="$("$tools/aapt2" dump permissions "$apk" | sed -n "s/^\(uses-\)\{0,1\}permission[^:]*: \(name=\)\{0,1\}'\{0,1\}\([^']*\)'\{0,1\}.*/\3/p" | sort -u)"
[ "$permissions" = "$expected" ] || fail "the permissions are [$permissions], expected [$expected]"

# AndroidX uses this entry to fetch an emoji font through Google Play services.
manifest="$("$tools/aapt2" dump xmltree --file AndroidManifest.xml "$apk")"
if grep -q "EmojiCompatInitializer" <<<"$manifest"; then fail "it asks Google Play services for a font"; fi

listing="$(unzip -Z1 "$apk")"
grep -qx "assets/public/index.html" <<<"$listing" || fail "the web app is not inside"
if grep -Eq "\.(ts|tsx|map)$" <<<"$listing"; then fail "a TypeScript or source map file is inside"; fi

certificate="$("$tools/apksigner" verify --print-certs "$apk")" || fail "the signature is not valid"
if grep -q "CN=Android Debug" <<<"$certificate"; then signing="debug key"; else signing="release key"; fi

sha256="$(sha256sum "$apk" | cut -d ' ' -f 1)"
printf '%s  %s\n' "$sha256" "$(basename "$apk")" >"$apk.sha256"

VARIANT="$variant" FILE="$(basename "$apk")" SHA256="$sha256" BYTES="$(wc -c <"$apk" | tr -d ' ')" \
VERSION="$version" PERMISSIONS="$permissions" SIGNING="$signing" node --input-type=module -e '
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const { VARIANT, FILE, SHA256, BYTES, VERSION, PERMISSIONS, SIGNING } = process.env;
const path = "verification-report.json";
const report = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : { apks: [] };
const entry = { variant: VARIANT, file: FILE, sha256: SHA256, bytes: Number(BYTES), version: VERSION, permissions: PERMISSIONS.split("\n").filter(Boolean), signing: SIGNING };
report.apks = [...report.apks.filter(({ variant }) => variant !== VARIANT), entry];
writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`);
'
echo "Verified $variant $version: permissions [${permissions}], signed with a $signing, sha256 $sha256"
