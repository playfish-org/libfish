# Deploying to Unraid

Playfish and Blofish run on an Unraid server as Docker containers made from Unraid templates
(`/boot/config/plugins/dockerMan/templates-user/my-<container>.xml`), so the Docker tab manages
them. The images are built on the server.

Each app has `deploy/unraid/deploy.sh`, which uses these:

| File | Runs | Does |
|---|---|---|
| `deploy-lib.sh` | here | Sends the app's working tree (tracked files, libfish's too) over ssh to `$UNRAID_SRC/<app>` |
| `server.sh` | on the server | Builds each image, and recreates a container from its template when its image changed |
| `template-command.php` | on the server | The `docker run` command for a template, made by Unraid's own code |

```sh
echo root@<server> > deploy/unraid/host   # once (git-ignored), or set UNRAID_HOST
deploy/unraid/deploy.sh                   # everything
deploy/unraid/deploy.sh playfish-torrent   # one image
```

The build (the commit, plus `-dirty-<time>` when there are changes not committed) is passed to
the images as `FISH_BUILD`: the apps' About shows it, and an open page sees that a newer build is
on the server and offers to reload.

Secret build arguments stay on the server, in `$UNRAID_SRC/<image>.args` (one `KEY=VALUE` a
line, mode 600), e.g. `blofish-server.args` with `BLOFISH_TMDB_API_KEY=…`.

The first build of an image takes a while (Playfish's ffmpeg is built from source); later ones
use BuildKit's caches and take seconds to a minute. `docker builder prune` empties those caches.
