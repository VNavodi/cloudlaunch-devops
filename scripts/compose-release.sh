#!/usr/bin/env bash
# Runs ON the EC2 host. Sent there by deploy-compose.sh and rollback-compose.sh.
#
#   compose-release.sh deploy TAG      deploy TAG; restore the current release on failure
#   compose-release.sh rollback [TAG]  return to TAG, or to the previous release
#
# State in $STATE_DIR: current_tag, previous_tag, admin_token, releases/TAG/docker-compose.yml
set -euo pipefail

ACTION="${1:?Usage: compose-release.sh deploy|rollback [TAG]}"
TAG="${2:-}"
: "${ECR_REGISTRY:?ECR_REGISTRY is required}"
AWS_REGION="${AWS_REGION:-ap-southeast-2}"
STATE_DIR="${STATE_DIR:-/opt/cloudlaunch}"
LOCK_FILE="${LOCK_FILE:-/var/lock/cloudlaunch-deploy.lock}"
HTTP_PORT="${HTTP_PORT:-80}"
WAIT_TIMEOUT="${WAIT_TIMEOUT:-120}"
HEALTH_ATTEMPTS="${HEALTH_ATTEMPTS:-10}"
HEALTH_DELAY="${HEALTH_DELAY:-3}"
export ECR_REGISTRY HTTP_PORT

die() { echo "ERROR: $*" >&2; exit 1; }

read_state() { cat "$STATE_DIR/$1" 2>/dev/null || true; }

write_state() {
  printf '%s\n' "$2" > "$STATE_DIR/$1.tmp"
  mv "$STATE_DIR/$1.tmp" "$STATE_DIR/$1"
}

release_file() { echo "$STATE_DIR/releases/$1/docker-compose.yml"; }

compose() {
  local tag=$1
  shift
  IMAGE_TAG="$tag" docker compose -p cloudlaunch -f "$(release_file "$tag")" "$@"
}

# Checks the page, and the API through the frontend proxy.
healthy() {
  local base="http://127.0.0.1:$HTTP_PORT"
  for _ in $(seq 1 "$HEALTH_ATTEMPTS"); do
    if curl --max-time 5 -fsS "$base/" >/dev/null 2>&1 &&
       curl --max-time 5 -fsS "$base/health" >/dev/null 2>&1 &&
       curl --max-time 5 -fsS "$base/api/services" >/dev/null 2>&1; then
      return 0
    fi
    sleep "$HEALTH_DELAY"
  done
  return 1
}

start_release() {
  compose "$1" up -d --remove-orphans --wait --wait-timeout "$WAIT_TIMEOUT" && healthy
}

# Keep only the images needed to run and to roll back; the disk is small.
prune_images() {
  local current previous image
  current=$(read_state current_tag)
  previous=$(read_state previous_tag)
  docker images --format '{{.Repository}}:{{.Tag}}' | while read -r image; do
    case "$image" in
      "$ECR_REGISTRY"/cloudlaunch-*:"$current") ;;
      "$ECR_REGISTRY"/cloudlaunch-*:"${previous:-$current}") ;;
      "$ECR_REGISTRY"/cloudlaunch-*) docker rmi "$image" >/dev/null 2>&1 || true ;;
    esac
  done
}

mkdir -p "$STATE_DIR/releases"
exec 9>"$LOCK_FILE"
flock -n 9 || die 'Another CloudLaunch operation is in progress.'

CURRENT=$(read_state current_tag)

# The dashboard's admin password: created once, and never leaves this host.
if [[ ! -s "$STATE_DIR/admin_token" ]]; then
  (umask 077; head -c 24 /dev/urandom | base64 | tr '+/' '-_' > "$STATE_DIR/admin_token")
fi
ADMIN_TOKEN=$(read_state admin_token)
export ADMIN_TOKEN

case "$ACTION" in
  deploy)
    [[ -n "$TAG" ]] || die 'deploy needs an image tag.'
    ;;
  rollback)
    [[ -n "$CURRENT" ]] || die 'Nothing is deployed, so there is nothing to roll back.'
    TAG="${TAG:-$(read_state previous_tag)}"
    [[ -n "$TAG" ]] || die 'No previous release is recorded.'
    [[ "$TAG" != "$CURRENT" ]] || die "$TAG is already the current release."
    [[ -f "$(release_file "$TAG")" ]] || die "Release $TAG was never deployed here."
    ;;
  *) die "Unknown action: $ACTION" ;;
esac
[[ "$TAG" =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$ ]] || die 'Invalid image tag.'

# A release keeps the Compose file it was first deployed with.
if [[ "$ACTION" == deploy && "$TAG" != "$CURRENT" ]]; then
  mkdir -p "$STATE_DIR/releases/$TAG"
  cp "${COMPOSE_SOURCE:?COMPOSE_SOURCE is required}" "$(release_file "$TAG")"
fi

# ECR login uses the instance role; the token is discarded on exit.
DOCKER_CONFIG=$(mktemp -d)
export DOCKER_CONFIG
trap 'rm -rf "$DOCKER_CONFIG"' EXIT
aws ecr get-login-password --region "$AWS_REGION" |
  docker login --username AWS --password-stdin "$ECR_REGISTRY" >/dev/null ||
  die 'ECR login failed; running containers were not changed.'

echo "Pulling release $TAG..."
compose "$TAG" pull --quiet || die 'Image pull failed; running containers were not changed.'

echo "Starting release $TAG (current: ${CURRENT:-none})..."
if start_release "$TAG"; then
  if [[ "$ACTION" == rollback ]]; then
    # Forget the bad release so a second rollback cannot return to it.
    rm -f "$STATE_DIR/previous_tag"
  elif [[ -n "$CURRENT" && "$CURRENT" != "$TAG" ]]; then
    write_state previous_tag "$CURRENT"
  fi
  write_state current_tag "$TAG"
  prune_images
  echo "SUCCESS: $ACTION complete; $TAG is healthy."
  exit 0
fi

echo "ERROR: Release $TAG is not healthy. Recent logs:" >&2
compose "$TAG" logs --tail 30 >&2 || true

if [[ -z "$CURRENT" || "$CURRENT" == "$TAG" ]]; then
  die 'No other release to restore. Manual recovery required.'
fi

echo "Restoring release $CURRENT..." >&2
if start_release "$CURRENT"; then
  die "$ACTION of $TAG failed; $CURRENT was restored and is healthy."
fi
die "CRITICAL: $ACTION of $TAG failed and $CURRENT could not be restored. Manual recovery required."
