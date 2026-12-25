#!/usr/bin/env bash
# Returns EC2 to the previous release, or to a given release deployed earlier.
# Does nothing unless ROLLBACK_ENABLED=true.
#
# Required: AWS_ACCOUNT_ID, INSTANCE_ID. Optional: AWS_REGION
set -euo pipefail

TAG="${1:-}"
SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=scripts/lib/ssm.sh
source "$SCRIPT_DIR/lib/ssm.sh"

[[ -z "$TAG" ]] || validate_tag "$TAG"

if [[ "${ROLLBACK_ENABLED:-false}" != true ]]; then
  echo 'DRY RUN: ROLLBACK_ENABLED is not true. No AWS commands sent.'
  exit 0
fi

load_config
require_instance
require_commands aws python3 base64
verify_account
run_release "$SCRIPT_DIR/../app/docker-compose.prod.yml" rollback "$TAG"
echo 'Rollback completed.'
