#!/usr/bin/env bash
# Deploys frontend and backend images that are already in ECR to EC2.
# Preflight only unless DEPLOY_ENABLED=true.
#
# Required: AWS_ACCOUNT_ID, and INSTANCE_ID when deploying. Optional: AWS_REGION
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

for REPO in cloudlaunch-backend cloudlaunch-frontend; do
  DIGEST=$(aws ecr describe-images --repository-name "$REPO" \
    --image-ids "imageTag=$TAG" --region "$REGION" \
    --query 'imageDetails[0].imageDigest' --output text) ||
    die "Image not found in ECR: $REPO:$TAG"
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
