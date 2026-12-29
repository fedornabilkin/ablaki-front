#!/usr/bin/env bash
set -Eeuo pipefail
umask 027

log() {
  printf '[frontend-deploy] %s\n' "$*"
}

die() {
  printf '[frontend-deploy] ERROR: %s\n' "$*" >&2
  return 1
}

deploy_root=''
web_root=''
sha=''
archive=''
healthcheck_url=''
target='production'
base=''

while [ "$#" -gt 0 ]; do
  case "$1" in
    --base)
      base="${2:-}"
      shift 2
      ;;
    --target)
      target="${2:-}"
      shift 2
      ;;
    --deploy-root)
      deploy_root="${2:-}"
      shift 2
      ;;
    --web-root)
      web_root="${2:-}"
      shift 2
      ;;
    --sha)
      sha="${2:-}"
      shift 2
      ;;
    --archive)
      archive="${2:-}"
      shift 2
      ;;
    --healthcheck-url)
      healthcheck_url="${2:-}"
      shift 2
      ;;
    *)
      die "Unknown argument: $1"
      ;;
  esac
done

case "$target" in
  production)
    expected_deploy_root='/opt/ablaki-frontend'
    expected_web_root='/var/www/ablakin.ru'
    ;;
  test)
    expected_deploy_root='/opt/ablaki-frontend-test'
    expected_web_root='/var/code/ablaki-front'
    ;;
  *) die 'Unknown deployment target' ;;
esac
[[ "$deploy_root" = "$expected_deploy_root" && "$web_root" = "$expected_web_root" ]] || die 'Deployment paths do not match selected target'

[[ "$deploy_root" =~ ^/[A-Za-z0-9._/-]+$ ]] || die 'Invalid deployment root'
[[ "$web_root" =~ ^/[A-Za-z0-9._/-]+$ ]] || die 'Invalid web root'
[[ "$deploy_root" != *..* && "$web_root" != *..* ]] || die 'Paths must not contain ..'
[[ "$deploy_root" != '/' && "$web_root" != '/' ]] || die 'Root filesystem cannot be a deployment target'
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || die 'Invalid Git commit SHA'
[[ -z "$base" || "$base" =~ ^[0-9a-f]{40}$ ]] || die 'Invalid published base SHA'
healthcheck_url_pattern='^https://[A-Za-z0-9._:-]+/?$'
if [[ "$target" = test ]]; then
  healthcheck_url_pattern='^https?://[A-Za-z0-9._:-]+/?$'
fi
[[ "$healthcheck_url" =~ $healthcheck_url_pattern ]] || die 'Invalid healthcheck URL'
[ -f "$archive" ] || die "Release archive does not exist: $archive"
[ -f "$archive.sha256" ] || die "Checksum file does not exist: $archive.sha256"

for command_name in curl find flock grep readlink rsync seq sha256sum tar tr; do
  command -v "$command_name" >/dev/null 2>&1 || die "$command_name is required"
done

deploy_root="$(readlink -f "$deploy_root")"
web_root="$(readlink -f "$web_root")"
[[ "$deploy_root" = "$expected_deploy_root" && "$web_root" = "$expected_web_root" ]] || die 'Deployment paths resolve outside selected target'
archive="$(readlink -f "$archive")"
[ "$deploy_root" != '/' ] && [ "$web_root" != '/' ] || die 'Resolved target cannot be the root filesystem'
case "$web_root/" in
  "$deploy_root/"*) die 'Web root must not be inside deployment root' ;;
esac
case "$deploy_root/" in
  "$web_root/"*) die 'Deployment root must not be inside web root' ;;
esac
[ -d "$web_root" ] || die "Web root does not exist: $web_root"
[ -w "$web_root" ] || die "Web root is not writable by $(id -un)"

# The former test checkout must be moved aside before this root holds only static files.
if [[ "$target" = test ]] && [[ -e "$web_root/.git" || -L "$web_root/.git" || -d "$web_root/project" || -f "$web_root/package.json" ]]; then
  die 'Test web root still contains a source checkout; move it outside /var/code/ablaki-front before deployment'
fi

case "$archive" in
  "$deploy_root"/incoming/*) ;;
  *) die 'Release archive must be inside the incoming directory' ;;
esac

mkdir -p "$deploy_root/releases"
state_dir="$deploy_root/releases"
current_marker="$state_dir/.current"
exec 9>"$state_dir/.deploy.lock"
flock -n 9 || die 'Another frontend deployment is already running'

# A newer publication while CI was running invalidates the selected change set.
if [[ -n "$base" ]]; then
  actual=$(tr -d '\r\n' < "$web_root/deploy-version.txt")
  [[ "$actual" = "$base" || "$actual" = "$sha" ]] || die 'Published version changed during checks; rerun the release'
fi

archive_dir="$(dirname "$archive")"
archive_name="$(basename "$archive")"
(
  cd "$archive_dir"
  sha256sum -c "$archive_name.sha256"
)

if tar -tzf "$archive" | grep -Eq '(^/|(^|/)\.\.(/|$))'; then
  die 'Archive contains an unsafe path'
fi

# Check the test archive itself before populating or reusing a SHA directory.
if [[ "$target" = test ]]; then
  packaged_sha=$(tar -xOzf "$archive" ./deploy-version.txt)
  [[ "$packaged_sha" = "$sha" ]] || die 'Test archive version does not match commit SHA'
fi

release="$deploy_root/releases/$sha"
ready_marker="$deploy_root/releases/$sha.ready"
if [ -e "$release" ] && [ ! -f "$ready_marker" ]; then
  die "Incomplete release directory already exists: $release"
fi

if [ ! -d "$release" ]; then
  mkdir "$release"
  tar -xzf "$archive" -C "$release"
  if find "$release" -type l -print -quit | grep -q .; then
    die 'Release contains a symbolic link'
  fi
  chmod -R u=rwX,go=rX "$release"
  [ -f "$release/index.html" ] || die 'Release does not contain index.html'
  [ -f "$release/deploy-version.txt" ] || die 'Release does not contain deploy-version.txt'
  printf '%s\n' "$sha" > "$ready_marker"
fi
[ -f "$release/index.html" ] || die 'Release does not contain index.html'
[ -f "$release/deploy-version.txt" ] || die 'Release does not contain deploy-version.txt'
[ "$(tr -d '\r\n' < "$release/deploy-version.txt")" = "$sha" ] || die 'Release version does not match commit SHA'

previous_release=''
if [ -f "$current_marker" ]; then
  previous_sha="$(tr -d '\r\n' < "$current_marker")"
  [[ "$previous_sha" =~ ^[0-9a-f]{40}$ ]] || die 'Current release marker contains an invalid SHA'
  previous_release="$deploy_root/releases/$previous_sha"
  [ -d "$previous_release" ] || die 'Current release directory does not exist'
elif [ ! -e "$current_marker" ]; then
  previous_release="$deploy_root/releases/pre-automation-$(date -u +%Y%m%dT%H%M%SZ)"
  mkdir "$previous_release"
  rsync --archive "$web_root/" "$previous_release/"
  chmod -R u=rwX,go=rX "$previous_release"
  printf '%s\n' 'pre-automation' > "$previous_release.ready"
else
  die 'Current release marker is not a regular file'
fi

# Only the test staging workflow supplies a checked CI manifest. Preserve two
# successful generations while the incoming one is being checked, even when
# health fails or the current SHA is deployed twice. Follow one link only.
reserve=''
older=''
hashed_asset='^[A-Za-z0-9._-]+-[A-Za-z0-9_-]{8}\.[A-Za-z0-9]+$'
if [[ "$target" = test ]]; then
  [[ ! -L "$state_dir" && ! -L "$current_marker" && ! -L "$web_root/assets" ]] || die 'Unsafe test state'
  if [[ -n "${previous_sha:-}" ]]; then
    [[ "$(cat "$web_root/deploy-version.txt")" = "$previous_sha" ]] || die 'Active test marker mismatch'
    if [[ -f "$previous_release.previous" ]]; then
      [[ ! -L "$previous_release.previous" ]] || die 'Invalid test reserve'
      older=$(cat "$previous_release.previous")
      [[ "$older" =~ ^[0-9a-f]{40}$ ]] || die 'Invalid test reserve'
      reserve="$state_dir/$older"
    fi
  fi
  for stored in "$sha" "${previous_sha:-}" "${older:-}"; do
    [[ -n "$stored" ]] || continue
    dir="$state_dir/$stored"
    [[ -d "$dir" && ! -L "$dir" && ! -L "$dir/assets" && ! -L "$dir.ready" &&
       "$(cat "$dir.ready")" = "$stored" && "$(cat "$dir/deploy-version.txt")" = "$stored" ]] ||
      die 'Stored test release does not match its SHA'
  done
  # A repeated SHA must still match the files from this CI run.
  [[ -f "$archive.files.sha256" && ! -L "$archive.files.sha256" ]] || die 'Missing test CI manifest'
  (cd "$release"; find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum) |
    cmp -s - "$archive.files.sha256" || die 'Cached release differs from CI manifest'
  # An automatic rollback must not replace a previously served hash either.
  for file in "$release"/assets/* "$previous_release"/assets/*; do
    name=${file##*/}
    [[ "$name" =~ $hashed_asset ]] || continue
    [[ -f "$file" && ! -L "$file" ]] || die 'Unsafe versioned asset'
    live="$web_root/assets/$name"
    if [[ -e "$live" || -L "$live" || "$file" = "$previous_release"/assets/* ]]; then
      [[ -f "$live" && ! -L "$live" ]] && cmp -s "$file" "$live" || die 'Versioned asset collision'
    fi
  done
fi

publish_release() {
  local source_dir="$1" file name
  local -a filters=('--exclude=.well-known/')
  # Publish lazy chunks before index.html can point at them.
  if [[ -d "$source_dir/assets" ]]; then
    rsync --archive --checksum --delay-updates "$source_dir/assets" "$web_root/" || return 1
  fi
  if [[ "$target" != test && "$source_dir" = "$release" && -n "${previous_sha:-}" ]]; then
    for file in "$previous_release"/assets/*; do
      name=${file##*/}
      if [[ -f "$file" && ! -L "$file" && "$name" =~ ^[A-Za-z0-9._-]+\.(js|css)$ ]]; then
        filters+=("--filter=protect /assets/$name")
      fi
    done
  fi
  if [[ "$target" = test ]]; then
    # Protect only versioned files from the other side and the prior good release.
    # Leave HTML, version markers and arbitrary loose files out of this reserve.
    local other="$previous_release" keep
    if [[ "$source_dir" != "$release" ]]; then other="$release"; fi
    for keep in "$other" "$reserve"; do
      [[ -n "$keep" && "$keep" != "$source_dir" ]] || continue
      for file in "$keep"/assets/*; do
        name=${file##*/}
        [[ -f "$file" && ! -L "$file" ]] || continue
        if [[ "$name" =~ $hashed_asset ]] ||
           [[ -n "${previous_sha:-}" && "$keep" = "$previous_release" && "$name" =~ ^[A-Za-z0-9._-]+\.(js|css)$ ]]; then
          filters+=("--filter=protect /assets/$name")
        fi
      done
    done
  fi
  rsync \
    --archive \
    --checksum \
    --delete-after \
    --delay-updates \
    "${filters[@]}" \
    "$source_dir/" \
    "$web_root/"
}

activated=0

rollback() {
  if [ -n "$previous_release" ] && [ -d "$previous_release" ]; then
    log "Rolling back static files to $(basename "$previous_release")"
    publish_release "$previous_release"
  else
    log 'No previous release is available for rollback'
  fi
}

on_error() {
  exit_code=$?
  trap - ERR
  log "Deployment failed with exit code $exit_code"
  if [ "$activated" -eq 1 ]; then
    rollback || log 'Automatic rollback also failed'
  fi
  exit "$exit_code"
}
trap on_error ERR

log "Publishing frontend release $sha to $web_root"
activated=1
publish_release "$release"

application_ready=0
version_url="${healthcheck_url%/}/deploy-version.txt?deploy=$sha"
for _ in $(seq 1 12); do
  deployed_version="$(
    curl \
      --connect-timeout 5 \
      --max-time 15 \
      --location \
      --max-redirs 3 \
      --fail \
      --silent \
      --show-error \
      --header 'Cache-Control: no-cache' \
      "$version_url" 2>/dev/null || true
  )"
  deployed_version="$(printf '%s' "$deployed_version" | tr -d '\r\n')"
  if [ "$deployed_version" = "$sha" ]; then
    application_ready=1
    break
  fi
  sleep 5
done
[ "$application_ready" -eq 1 ] || die 'Frontend health check failed'

# The version marker alone can succeed when a proxy still serves old HTML or JS.
asset=$(grep -oE 'src="/assets/[A-Za-z0-9._/-]+\.js"' "$release/index.html" | sed -n '1{s/^src="//;s/"$//;p;}')
[[ "$asset" == /assets/* && "$asset" != *..* && -f "$release$asset" ]] || die 'Missing entry script'
public_url=${healthcheck_url%/}
public_html=$(curl --fail --silent --show-error --compressed --max-time 8 "$public_url/?deploy=$sha")
[[ "$public_html" == *"src=\"$asset\""* ]] || die 'Public SPA references a different entry script'
expected_hash=$(sha256sum < "$release$asset")
public_hash=$(curl --fail --silent --show-error --compressed --max-time 8 "$public_url$asset" | sha256sum)
[[ "$public_hash" == "$expected_hash" ]] || die 'Public entry script differs from the release'

# Aggregate measurements only. Check the public vhost, including proxies between it and the SPA.
if [[ "$target" = test && -d "$release/assets" ]] && command -v python3 >/dev/null; then
  python3 - "$public_url" "$release" "$asset" <<'PYHTTP' || log "TEST_HTTP unavailable"
import pathlib, re, sys, urllib.request
url, root, entry = sys.argv[1:]
images = sorted((pathlib.Path(root) / "assets").glob("*.webp"))
if images:
    def measure(kind, path):
        req = urllib.request.Request(url + path, method="GET" if kind == "js" else "HEAD",
                                     headers={"Accept-Encoding": "gzip"})
        with urllib.request.urlopen(req, timeout=6) as res:
            cache = res.headers.get("Cache-Control", "").lower()
            size = len(res.read()) if kind == "js" else int(res.headers.get("Content-Length", 0))
            local = pathlib.Path(root, path.lstrip("/") if kind != "html" else "index.html").stat().st_size
            age = re.search(r"max-age=(\d+)", cache)
            print("TEST_HTTP %s bytes=%d file=%d gzip=%d vary=%d immutable=%d max_age=%d no_store=%d webp_type=%d validator=%d revalidate=%d" %
                  (kind, size, local, res.headers.get("Content-Encoding") == "gzip",
                   "accept-encoding" in res.headers.get("Vary", "").lower(), "immutable" in cache,
                   int(age[1]) if age else -1, "no-store" in cache, res.headers.get_content_type() == "image/webp",
                   "ETag" in res.headers or "Last-Modified" in res.headers, "no-cache" in cache or "must-revalidate" in cache))
    try:
        measure("html", "/")
        measure("js", entry)
        measure("webp", "/assets/" + images[0].name)
    except (OSError, ValueError):
        print("TEST_HTTP unavailable")
PYHTTP
fi

if [[ "$target" = test && -n "${previous_sha:-}" && "$previous_sha" != "$sha" ]]; then
  [[ ! -L "$release.previous.tmp" && ! -L "$release.previous" ]] || die 'Unsafe test reserve'
  printf '%s\n' "$previous_sha" > "$release.previous.tmp"
  mv -f "$release.previous.tmp" "$release.previous"
fi
temporary_marker="$state_dir/.current-$sha"
printf '%s\n' "$sha" > "$temporary_marker"
mv -f "$temporary_marker" "$current_marker"
activated=0

rm -f "$archive" "$archive.sha256"
log "Frontend deployment $sha completed successfully"
