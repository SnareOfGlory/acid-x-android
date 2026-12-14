#!/usr/bin/env bash
# TRACE MF-uX release: build the actual Android native app and verify its identity.
# SRC https://developer.android.com/tools/apksigner
# SRC https://developer.android.com/tools/aapt2
# SRC https://developer.android.com/tools/zipalign
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
fail() { printf 'RELEASE BLOCKED: %s\n' "$*" >&2; exit 1; }
[[ $# -eq 1 && $1 =~ ^[1-9][0-9]{0,9}$ ]] || fail 'usage: bash tools/build_mfux_release.sh VERSION_CODE'
version="$1"
(( version >= 13 && version <= 2100000000 )) || fail 'version code must be 13–2100000000'
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[[ -n "$sdk" && -d "$sdk" ]] || fail 'Android SDK missing'
export ANDROID_HOME="$sdk"
buildtools="$sdk/build-tools/34.0.0"
mkdir -p dist
name="ACID-X-N-MF-uX-$version.apk"
rm -f "dist/$name" "dist/$name.sha256" "dist/$name.verification.txt"
stage="$(mktemp -d "$root/dist/.mfux-build.XXXXXXXX")"
trap 'rm -rf "$stage"' EXIT
bash tests/test_reactive.sh
python3 tools/build_native_js.py
gradle --no-daemon --stacktrace -p android-next -PmfuxVersionCode="$version" :app:clean :app:assembleRelease
apk=android-next/app/build/outputs/apk/release/app-release.apk
[[ -s "$apk" ]] || fail 'missing APK'
"$buildtools/apksigner" verify --verbose --print-certs "$apk" > "$stage/signature.txt"
expected=79bee6905ba5d064ba705724dda14fac5bbf5212947b0f7036bcf60c2531c077
mapfile -t signers < <(awk '/^Signer #[0-9]+ certificate SHA-256 digest: / {print tolower($NF)}' "$stage/signature.txt")
[[ ${#signers[@]} -eq 1 && ${signers[0]} == "$expected" ]] || fail 'APK signing certificate differs from build 12'
"$buildtools/aapt2" dump badging "$apk" > "$stage/badging.txt"
grep -Eq "^package: name='com\.snareofglory\.acidx\.next' versionCode='$version' versionName='1\.0\.$version'([[:space:]]|$)" "$stage/badging.txt" || fail 'incorrect package or version'
"$buildtools/zipalign" -c -v 4 "$apk" > "$stage/alignment.txt"
python3 - "$apk" <<'PY'
import sys
import zipfile
with zipfile.ZipFile(sys.argv[1]) as apk:
    corrupt = apk.testzip()
    if corrupt is not None:
        raise SystemExit(f'Corrupt APK entry: {corrupt}')
    for name in ('AndroidManifest.xml', 'classes.dex', 'lib/arm64-v8a/libacidxn.so', 'assets/js/scripts.txt'):
        if name not in apk.namelist() or not apk.getinfo(name).file_size:
            raise SystemExit(f'Missing/empty release APK entry: {name}')
    if any(n.startswith('lib/armeabi-v7a/') for n in apk.namelist()):
        raise SystemExit('32-bit armeabi-v7a library still packed')
    for script in apk.read('assets/js/scripts.txt').decode('utf-8').splitlines():
        if script and not apk.getinfo('assets/js/' + script).file_size:
            raise SystemExit(f'Empty script: {script}')
print('PASS: APK integrity, arm64 library only, and bundled scripts')
PY
cp "$apk" "$stage/$name"
{
    printf 'Package: com.snareofglory.acidx.next\nVersion: %s\n' "$version"
    cat "$stage/signature.txt" "$stage/badging.txt" "$stage/alignment.txt"
    printf '\nPASS: APK integrity, both native architectures, and bundled scripts\n'
    printf 'Physical-device performance and visual acceptance still require target device testing.\n'
} > "$stage/$name.verification.txt"
(cd "$stage" && sha256sum "$name" > "$name.sha256")
mv "$stage/$name" "$stage/$name.sha256" "$stage/$name.verification.txt" dist/
printf 'VERIFIED RELEASE: %s/dist/%s\n' "$root" "$name"
