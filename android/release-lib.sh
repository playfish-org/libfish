#!/bin/bash
# android/release-lib.sh
# Libfish: https://playfish.org
# Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
#
# Publishes an app's signed Android TV app as a GitHub release, for installed apps to update from.

# Sourced by an app's apps/<app>-androidtv/release.sh, which sets first:
#   NAME          the app's name ("Playfish")
#   TAG           the releases' tag before the version ("playfish-tv-")
#   REPO_PROP     gradle.properties' key for the GitHub repository ("playfishUpdateRepo")
#   VERSION_VAL   app/build.gradle.kts' version value ("playfishVersion")
#
#   ./release.sh ["what's new, shown on the TV"]
#
# Before: raise the version in app/build.gradle.kts (each release a higher one), and commit and
# push (the release is tagged at the repository's main). Needs: the repository in
# gradle.properties, keystore.properties (the release key: updates signed with any other key are
# refused by every installed app), and `gh auth login`.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[1]}")"

repo=$(sed -n "s/^$REPO_PROP=//p" gradle.properties)
[ -n "$repo" ] || { echo "Set $REPO_PROP=owner/name in gradle.properties first." >&2; exit 1; }
[ -f keystore.properties ] || { echo "No keystore.properties: the release must be signed with the release key." >&2; exit 1; }
version=$(sed -n "s/^val $VERSION_VAL = \"\(.*\)\"\$/\1/p" app/build.gradle.kts)
[ -n "$version" ] || { echo "Couldn't read $VERSION_VAL from app/build.gradle.kts." >&2; exit 1; }
tag="$TAG$version"
if gh release view "$tag" --repo "$repo" >/dev/null 2>&1; then
  echo "$tag is already released: raise $VERSION_VAL in app/build.gradle.kts." >&2
  exit 1
fi

# The Android build needs Java 17 (a newer JDK in JAVA_HOME fails): PLAYFISH_JAVA_HOME, else
# Homebrew's openjdk@17 when it's there, else JAVA_HOME as it is.
jdk=${PLAYFISH_JAVA_HOME:-}
[ -n "$jdk" ] || { [ -d /opt/homebrew/opt/openjdk@17 ] && jdk=/opt/homebrew/opt/openjdk@17; }
JAVA_HOME=${jdk:-${JAVA_HOME:-}} ./gradlew -q assembleRelease
mkdir -p build/release
apk="build/release/$tag.apk"
cp app/build/outputs/apk/release/app-release.apk "$apk"

notes=${1:-"$NAME for Android TV $version."}
gh release create "$tag" "$apk" --repo "$repo" --title "$NAME for Android TV $version" --notes "$notes"
echo "Released $tag: TVs ask about it the next time Playfish starts or comes back to the front (About: at once)."
