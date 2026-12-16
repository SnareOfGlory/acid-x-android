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
import struct
import sys
import zipfile
with zipfile.ZipFile(sys.argv[1]) as apk:
    corrupt = apk.testzip()
    if corrupt is not None:
        raise SystemExit(f'Corrupt APK entry: {corrupt}')
    for name in ('AndroidManifest.xml', 'classes.dex', 'lib/arm64-v8a/libacidxn.so', 'assets/js/scripts.txt'):
        if name not in apk.namelist() or not apk.getinfo(name).file_size:
            raise SystemExit(f'Missing/empty release APK entry: {name}')
    # TRACE ACIDX-16K: verify both uncompressed APK storage and ELF segments.
    # SRC https://developer.android.com/guide/practices/page-sizes
    # SRC https://gabi.xinuos.com/elf/07-pheader.html
    # IMPL Fail this release on any ABI, packaging or alignment mismatch.
    lib = 'lib/arm64-v8a/libacidxn.so'
    if [n for n in apk.namelist() if n.endswith('.so')] != [lib]:
        raise SystemExit('Expected only libacidxn.so for arm64-v8a')
    info = apk.getinfo(lib)
    with open(sys.argv[1], 'rb') as source:
        source.seek(info.header_offset + 26)
        name_size, extra_size = struct.unpack('<HH', source.read(4))
    data_offset = info.header_offset + 30 + name_size + extra_size
    if info.compress_type != zipfile.ZIP_STORED or data_offset % 16384:
        raise SystemExit('Native library must be stored at a 16 KiB APK offset')
    elf = apk.read(info)
    if elf[:6] != b'\x7fELF\x02\x01' or struct.unpack_from('<H', elf, 18)[0] != 183:
        raise SystemExit('Native library must be little-endian ELF64 for AArch64')
    phoff = struct.unpack_from('<Q', elf, 32)[0]
    size, count = struct.unpack_from('<HH', elf, 54)
    if size != 56 or phoff + count * size > len(elf):
        raise SystemExit('Invalid ELF64 program header table')
    loads = 0
    for i in range(count):
        kind, _, offset, address, _, _, _, align = struct.unpack_from(
            '<IIQQQQQQ', elf, phoff + size * i
        )
        if kind == 1:
            loads += 1
            if align < 16384 or align & (align - 1) or (address - offset) % align:
                raise SystemExit(f'ELF segment {i} failed 16 KiB alignment ({align})')
    if not loads:
        raise SystemExit('No loadable ELF segments found')
    for script in apk.read('assets/js/scripts.txt').decode('utf-8').splitlines():
        if script and not apk.getinfo('assets/js/' + script).file_size:
            raise SystemExit(f'Empty script: {script}')
print('PASS: APK integrity, ARM64 only, 16 KiB APK and ELF alignment, and bundled scripts')
PY
cp "$apk" "$stage/$name"
{
    printf 'Package: com.snareofglory.acidx.next\nVersion: %s\n' "$version"
    cat "$stage/signature.txt" "$stage/badging.txt" "$stage/alignment.txt"
    printf '\nPASS: APK integrity, ARM64 only, 16 KiB APK and ELF alignment, and bundled scripts\n'
    printf 'Physical-device performance and visual acceptance still require target device testing.\n'
} > "$stage/$name.verification.txt"
(cd "$stage" && sha256sum "$name" > "$name.sha256")
mv "$stage/$name" "$stage/$name.sha256" "$stage/$name.verification.txt" dist/
printf 'VERIFIED RELEASE: %s/dist/%s\n' "$root" "$name"
