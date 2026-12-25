# shellcheck shell=bash
# Shared helpers for running the CloudLaunch release script on EC2 through SSM.
# Source this file; it is not meant to be executed.

die() { echo "ERROR: $*" >&2; exit 1; }

require_commands() {
  local cmd
  for cmd in "$@"; do
    command -v "$cmd" >/dev/null 2>&1 || die "Missing required command: $cmd"
  done
}

validate_tag() {
  [[ "$1" =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$ ]] || die 'Invalid image tag.'
}

# Reads the target from the environment so no account details live in Git.
load_config() {
  REGION="${AWS_REGION:-ap-southeast-2}"
  ACCOUNT="${AWS_ACCOUNT_ID:?Set AWS_ACCOUNT_ID to the 12-digit account ID}"
  [[ "$REGION" =~ ^[a-z0-9-]+$ ]] || die 'Invalid AWS_REGION.'
  [[ "$ACCOUNT" =~ ^[0-9]{12}$ ]] || die 'AWS_ACCOUNT_ID must be 12 digits.'
  ECR_REGISTRY="$ACCOUNT.dkr.ecr.$REGION.amazonaws.com"
}

require_instance() {
  : "${INSTANCE_ID:?Set INSTANCE_ID to the EC2 instance ID}"
  [[ "$INSTANCE_ID" =~ ^i-[a-f0-9]+$ ]] || die 'Invalid INSTANCE_ID.'
}

verify_account() {
  local identity
  identity=$(aws sts get-caller-identity --query Account --output text --region "$REGION")
  [[ "$identity" == "$ACCOUNT" ]] || die "Unexpected AWS account: $identity"
  echo "AWS account verified: $identity"
}

# run_release COMPOSE_FILE ACTION [TAG]
# Sends compose-release.sh and the Compose file to EC2, runs it, and waits.
# Every interpolated value is validated above or is base64.
run_release() {
  local compose_file=$1 action=$2 tag=${3:-}
  local script_b64 compose_b64 remote parameters command_id status=''

  script_b64=$(base64 -w0 "$SCRIPT_DIR/compose-release.sh")
  compose_b64=$(base64 -w0 "$compose_file")
  remote=$(cat <<REMOTE
set -eu
WORK=\$(mktemp -d)
trap 'rm -rf "\$WORK"' EXIT
printf '%s' '$script_b64' | base64 -d > "\$WORK/compose-release.sh"
printf '%s' '$compose_b64' | base64 -d > "\$WORK/docker-compose.yml"
export AWS_REGION='$REGION' ECR_REGISTRY='$ECR_REGISTRY' COMPOSE_SOURCE="\$WORK/docker-compose.yml"
bash "\$WORK/compose-release.sh" '$action' '$tag'
REMOTE
)
  parameters=$(printf '%s' "$remote" |
    python3 -c 'import json,sys; print(json.dumps({"commands":[sys.stdin.read()]}))')

  command_id=$(aws ssm send-command --instance-ids "$INSTANCE_ID" \
    --document-name AWS-RunShellScript --parameters "$parameters" \
    --timeout-seconds 600 --region "$REGION" \
    --query 'Command.CommandId' --output text)
  echo "SSM command ID: $command_id"

  for _ in $(seq 1 "${SSM_POLL_ATTEMPTS:-180}"); do
    status=$(aws ssm get-command-invocation --command-id "$command_id" \
      --instance-id "$INSTANCE_ID" --region "$REGION" \
      --query Status --output text 2>/dev/null || true)
    case "$status" in
      Success|Failed|Cancelled|TimedOut) break ;;
    esac
    sleep "${SSM_POLL_DELAY:-5}"
  done

  aws ssm get-command-invocation --command-id "$command_id" \
    --instance-id "$INSTANCE_ID" --region "$REGION" \
    --query '[StandardOutputContent,StandardErrorContent]' --output text || true
  [[ "$status" == Success ]] ||
    die "SSM command $command_id ended with status ${status:-unknown}. Check EC2 before retrying."
}
