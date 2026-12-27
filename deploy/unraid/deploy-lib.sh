#!/bin/bash
# deploy/unraid/deploy-lib.sh
# Libfish: https://playfish.org
# Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
#
# Deploys an app from this computer to an Unraid server: sends its sources, builds there.

# Sourced by an app's deploy/unraid/deploy.sh, which sets first:
#   APP      the app's name (its sources go to $UNRAID_SRC/$APP on the server)
#   IMAGES   "image|dockerfile|container" for each image it builds (server.sh)
#   before   (optional) a function run here first, e.g. the tests
#
# What's sent is the app's working tree as it is, with the libfish submodule's: the files git
# tracks and new ones not ignored (changes not committed yet included), so a deploy needs no
# commit or push. The server
# builds the images itself (it's x86, this Mac arm64) and recreates the changed containers.
#
# Options:  [--skip-tests] [image ...]   only those images (default: all of them)
# Settings (environment, or deploy/unraid/host: one line, the server, git-ignored):
#   UNRAID_HOST   the server to ssh to, e.g. root@tower.local
#   UNRAID_SRC    where the sources go there (default /mnt/cache/appdata/fish-src)
set -euo pipefail

root=$(git -C "$(dirname "${BASH_SOURCE[1]}")" rev-parse --show-toplevel)
cd "$root"
skip_tests=false
only=()
for a in "$@"; do
  case $a in
    --skip-tests) skip_tests=true ;;
    -h | --help)
      sed -n '/^# Options/,/^#   UNRAID_SRC/p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    -*) echo "Unknown option $a" >&2; exit 2 ;;
    *) only+=("$a") ;;
  esac
done

host=${UNRAID_HOST:-}
[ -n "$host" ] || { [ -f deploy/unraid/host ] && host=$(tr -d '[:space:]' <deploy/unraid/host); }
[ -n "$host" ] || { echo "Which server? Set UNRAID_HOST=root@<server>, or put it in deploy/unraid/host." >&2; exit 2; }
src=${UNRAID_SRC:-/mnt/cache/appdata/fish-src}

specs=()
for spec in "${IMAGES[@]}"; do
  image=${spec%%|*}
  if [ ${#only[@]} -eq 0 ] || printf '%s\n' "${only[@]}" | grep -qx "$image"; then specs+=("$spec"); fi
done
[ ${#specs[@]} -gt 0 ] || { echo "No such image: ${only[*]} (there are: $(printf '%s ' "${IMAGES[@]%%|*}"))" >&2; exit 2; }

[ -d libfish/deploy ] || { echo "The libfish submodule isn't checked out: git submodule update --init" >&2; exit 1; }
if ! $skip_tests && declare -F before >/dev/null; then before; fi

# The build: the commit, and when the working tree has changes, those and the time.
build=$(git rev-parse --short=8 HEAD)
[ -z "$(git status --porcelain --ignore-submodules=none)" ] || build="$build-dirty-$(date +%Y%m%d%H%M)"

echo "Deploying $APP ($build) to $host: ${specs[*]%%|*}"
# (Without macOS's extended attributes, e.g. com.apple.provenance: Linux's tar warns about each.)
# The files: every one git tracks that's there (a deleted one not committed yet isn't), and new
# ones not added yet (not ignored ones), the app's and libfish's.
files() {
  git ls-files -z --recurse-submodules
  git ls-files -z --others --exclude-standard
  git -C libfish ls-files -z --others --exclude-standard | while IFS= read -r -d '' f; do printf 'libfish/%s\0' "$f"; done
}
files | while IFS= read -r -d '' f; do [ -e "$f" ] && printf '%s\0' "$f"; done |
  COPYFILE_DISABLE=1 tar --no-xattrs --no-mac-metadata --null -T - -czf - |
  ssh "$host" "set -e
    dest='$src/$APP'
    rm -rf \"\$dest.new\"
    mkdir -p \"\$dest.new\"
    tar --warning=no-unknown-keyword -xzf - -C \"\$dest.new\"
    rm -rf \"\$dest\"
    mv \"\$dest.new\" \"\$dest\"
    cd \"\$dest\"
    bash libfish/deploy/unraid/server.sh '$build' $(printf "'%s' " "${specs[@]}")"
echo "Deployed $APP ($build)."
