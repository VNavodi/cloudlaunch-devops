#!/usr/bin/env bash
# Deploys frontend and backend images that are already in ECR to EC2.
# Preflight only unless DEPLOY_ENABLED=true.
#
# Required: AWS_ACCOUNT_ID, and INSTANCE_ID when deploying. Optional: AWS_REGION,
# and IMAGE_WAIT_SECONDS to wait for images that CI is still building (default 0)
set -euo pipefail

TAG="${1:?Usage: scripts/deploy-compose.sh IMAGE_TAG}"
SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
COMPOSE_FILE="$SCRIPT_DIR/../app/docker-compose.prod.yml"
# shellcheck source=scripts/lib/ssm.sh
source "$SCRIPT_DIR/lib/ssm.sh"

validate_tag "$TAG"
load_config
require_commands aws docker python3 base64
verify_account

ECR_REGISTRY="$ECR_REGISTRY" IMAGE_TAG="$TAG" \
  docker compose -f "$COMPOSE_FILE" config --quiet
echo 'Compose configuration is valid.'

# Prints the digest. Retries only while the image is missing, until the deadline.
IMAGE_DEADLINE=$((SECONDS + ${IMAGE_WAIT_SECONDS:-0}))
image_digest() {
  local output
  until output=$(aws ecr describe-images --repository-name "$1" \
      --image-ids "imageTag=$TAG" --region "$REGION" \
      --query 'imageDetails[0].imageDigest' --output text 2>&1); do
    if [[ "$output" != *ImageNotFoundException* ]] || ((SECONDS >= IMAGE_DEADLINE)); then
      echo "$output" >&2
      return 1
    fi
    echo "Waiting for $1:$TAG in ECR..." >&2
    sleep "${IMAGE_POLL_DELAY:-15}"
  done
  echo "$output"
}

for REPO in cloudlaunch-backend cloudlaunch-frontend; do
  DIGEST=$(image_digest "$REPO") || die "Image not available in ECR: $REPO:$TAG"
  [[ "$DIGEST" =~ ^sha256:[a-f0-9]{64}$ ]] || die "Invalid digest for $REPO:$TAG"
  echo "Image verified: $REPO:$TAG ($DIGEST)"
done

if [[ "${DEPLOY_ENABLED:-false}" != true ]]; then
  echo 'DRY RUN: Preflight passed. DEPLOY_ENABLED is not true, so EC2 was not changed.'
  exit 0
fi

require_instance
run_release "$COMPOSE_FILE" deploy "$TAG"
echo "Deployment of $TAG completed."
