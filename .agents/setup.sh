#!/usr/bin/env bash
set -euo pipefail

# Allow ~/.bashrc exports to apply in non-interactive shells (e.g. via BASH_ENV).
sed -i '/case \$- in/,/esac/d' "$HOME/.bashrc" 2>/dev/null || true

# 1. Gradle 8.10.2 (matches CI and satisfies AGP 8.7.3's Gradle >= 8.9 requirement).
GRADLE_VERSION="8.10.2"
GRADLE_DIR="$HOME/.local/gradle-${GRADLE_VERSION}"
if [ ! -x "${GRADLE_DIR}/bin/gradle" ]; then
  mkdir -p "$HOME/.local"
  TMP_ZIP="$(mktemp /tmp/gradle-XXXXXX.zip)"
  trap 'rm -f "$TMP_ZIP"' EXIT
  curl -fsSL "https://services.gradle.org/distributions/gradle-${GRADLE_VERSION}-bin.zip" -o "$TMP_ZIP"
  unzip -q -o "$TMP_ZIP" -d "$HOME/.local"
  rm -f "$TMP_ZIP"
  trap - EXIT
fi

GRADLE_PATH_EXPORT="export PATH=\"\$HOME/.local/gradle-${GRADLE_VERSION}/bin:\$PATH\""
grep -qxF "$GRADLE_PATH_EXPORT" "$HOME/.bashrc" 2>/dev/null || echo "$GRADLE_PATH_EXPORT" >> "$HOME/.bashrc"
export PATH="${GRADLE_DIR}/bin:${PATH}"

# 2. Route Maven Central through Google's official mirror to avoid HTTP 429 rate limits.
mkdir -p "$HOME/.gradle/init.d"
cat <<'EOF' > "$HOME/.gradle/init.d/maven-central-mirror.gradle"
def mirrorUrl = "https://maven-central.storage-download.googleapis.com/maven2"
def rewriteRepos = { repos ->
    repos.all { repo ->
        if (repo instanceof org.gradle.api.artifacts.repositories.MavenArtifactRepository) {
            def u = repo.url?.toString() ?: ""
            if (u.startsWith("https://repo.maven.apache.org/maven2") || u.startsWith("https://repo1.maven.org/maven2")) {
                repo.setUrl(mirrorUrl)
            }
        }
    }
}
beforeSettings { settings ->
    rewriteRepos(settings.pluginManagement.repositories)
    rewriteRepos(settings.dependencyResolutionManagement.repositories)
}
EOF

# 3. Android SDK components needed for native builds (compileSdk 35, CMake 3.22.1, NDK 27).
SDK_ROOT="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/opt/android-sdk}}"
if command -v sdkmanager >/dev/null 2>&1; then
  yes | sdkmanager --licenses >/dev/null 2>&1 || true
  SDK_PKGS=()
  [ -d "${SDK_ROOT}/platforms/android-35" ] || SDK_PKGS+=("platforms;android-35")
  [ -d "${SDK_ROOT}/build-tools/35.0.0" ] || SDK_PKGS+=("build-tools;35.0.0")
  [ -d "${SDK_ROOT}/cmake/3.22.1" ] || SDK_PKGS+=("cmake;3.22.1")
  [ -d "${SDK_ROOT}/ndk/27.0.12077973" ] || SDK_PKGS+=("ndk;27.0.12077973")
  if [ "${#SDK_PKGS[@]}" -gt 0 ]; then
    sdkmanager --install "${SDK_PKGS[@]}"
  fi
fi

# 4. Python dependencies for Chrome-vs-native audio tests (tests/*.py).
if ! python3 -c "import numpy" >/dev/null 2>&1; then
  pip install --no-input -q numpy
fi
if ! python3 -c "import playwright" >/dev/null 2>&1; then
  pip install --no-input -q playwright
fi

# 5. Build desktop offline renderer (replay) and QuickJS headless runner (headless).
cmake -S desktop -B desktop/build
cmake --build desktop/build -j"$(nproc)"
