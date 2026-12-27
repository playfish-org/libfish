#!/bin/bash
# deploy/unraid/server.sh
# Libfish: https://playfish.org
# Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
#
# On the Unraid server: builds an app's images and recreates the containers whose image changed.

# Run by deploy.sh from the app's source on the server (the current directory), as
#   server.sh BUILD "image|dockerfile|container" ...
# For each image: `docker build` (BuildKit's caches make an unchanged one take seconds), then, if
# the image is new, the container is made again from its Unraid template
# (/boot/config/plugins/dockerMan/templates-user/my-<container>.xml), as the Docker tab would.
#
# Build arguments that are secrets stay on the server: ../<image>.args (next to the sources, one
# KEY=VALUE a line, mode 600) is passed as --build-arg for that image. BUILD (the deploy's
# commit) is passed to every image as FISH_BUILD, for the apps' About.
set -euo pipefail
build=$1
shift
here=$(cd "$(dirname "$0")" && pwd)
templates=/boot/config/plugins/dockerMan/templates-user

for spec in "$@"; do
  IFS='|' read -r image dockerfile container <<<"$spec"
  args=(--build-arg "FISH_BUILD=$build")
  if [ -f "../$image.args" ]; then
    while IFS= read -r line || [ -n "$line" ]; do
      [ -n "$line" ] && [ "${line:0:1}" != "#" ] && args+=(--build-arg "$line")
    done <"../$image.args"
  fi
  before=$(docker image inspect -f '{{.Id}}' "$image" 2>/dev/null || true)
  echo "== $image: building"
  docker build -q -f "$dockerfile" "${args[@]}" -t "$image" . >/dev/null
  after=$(docker image inspect -f '{{.Id}}' "$image")
  if [ "$before" = "$after" ]; then
    echo "   unchanged: $container left as it is"
    continue
  fi
  template="$templates/my-$container.xml"
  if [ ! -f "$template" ]; then
    echo "   built; no Unraid template $template, so no container was made" >&2
    continue
  fi
  cmd=$(php "$here/template-command.php" "$template")
  docker stop "$container" >/dev/null 2>&1 || true
  docker container rm "$container" >/dev/null 2>&1 || true
  eval "$cmd" >/dev/null
  docker start "$container" >/dev/null
  echo "   $container: $(docker ps --filter "name=^$container\$" --format '{{.Status}}')"
done
# The images the new ones replaced (untagged now).
docker image prune -f >/dev/null
