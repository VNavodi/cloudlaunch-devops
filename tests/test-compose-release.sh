#!/usr/bin/env bash
# Tests the Compose deployment scripts with mocked docker, aws and curl.
# "Healthy" is simulated: a release whose tag starts with "bad" never is.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
mkdir "$WORK/bin"

cat > "$WORK/bin/docker" <<'MOCK'
#!/usr/bin/env bash
echo "docker ${IMAGE_TAG:-} $*" >> "$MOCK_LOG"
case "$*" in
  login*) cat >/dev/null ;;
  *" pull "*) [[ "$IMAGE_TAG" != missing* ]] ;;
  *" up "*) echo "$IMAGE_TAG" > "$MOCK_RUNNING"; [[ "$IMAGE_TAG" != bad* ]] ;;
esac
MOCK
cat > "$WORK/bin/curl" <<'MOCK'
#!/usr/bin/env bash
[[ "$(cat "$MOCK_RUNNING")" != sick* ]]
MOCK
cat > "$WORK/bin/aws" <<'MOCK'
#!/usr/bin/env bash
echo "aws $*" >> "$MOCK_LOG"
case "$*" in
  *get-login-password*) echo token ;;
  *get-caller-identity*) echo "${MOCK_ACCOUNT:-123456789012}" ;;
  *describe-images*)
    # The misses file holds how many lookups fail before the image appears.
    misses=$(cat "$MOCK_LOG.misses" 2>/dev/null || echo 0)
    if ((misses > 0)); then
      echo $((misses - 1)) > "$MOCK_LOG.misses"
      echo "${MOCK_ECR_ERROR:-ImageNotFoundException}" >&2
      exit 1
    fi
    printf 'sha256:%064d\n' 0 ;;
  *send-command*)
    # Run the payload the way SSM would, to test the whole path.
    while [[ "$1" != --parameters ]]; do shift; done
    printf '%s' "$2" | python3 -c 'import json,sys; print(json.load(sys.stdin)["commands"][0])' > "$MOCK_LOG.payload"
    if sh "$MOCK_LOG.payload" > "$MOCK_LOG.out" 2>&1; then echo Success; else echo Failed; fi > "$MOCK_LOG.status"
    echo mock-command-id ;;
  *"--query Status"*) cat "$MOCK_LOG.status" ;;
  *get-command-invocation*) cat "$MOCK_LOG.out" ;;
esac
MOCK
chmod +x "$WORK"/bin/*

export PATH="$WORK/bin:$PATH" MOCK_LOG="$WORK/log" MOCK_RUNNING="$WORK/running"
export STATE_DIR="$WORK/state" LOCK_FILE="$WORK/lock"
export HEALTH_ATTEMPTS=1 HEALTH_DELAY=0 SSM_POLL_DELAY=0 SSM_POLL_ATTEMPTS=2
export AWS_ACCOUNT_ID=123456789012 INSTANCE_ID=i-0123456789abcdef0
unset DEPLOY_ENABLED ROLLBACK_ENABLED AWS_REGION MOCK_ACCOUNT

fail() { echo "FAIL: $*"; cat "$WORK/output"; exit 1; }
deploy() { DEPLOY_ENABLED=true bash "$ROOT/scripts/deploy-compose.sh" "$@" > "$WORK/output" 2>&1; }
rollback() { ROLLBACK_ENABLED=true bash "$ROOT/scripts/rollback-compose.sh" "$@" > "$WORK/output" 2>&1; }
expect_state() { # current previous running
  [[ "$(cat "$STATE_DIR/current_tag" 2>/dev/null)" == "$1" ]] || fail "current tag should be '$1'"
  [[ "$(cat "$STATE_DIR/previous_tag" 2>/dev/null)" == "$2" ]] || fail "previous tag should be '$2'"
  [[ "$(cat "$MOCK_RUNNING")" == "$3" ]] || fail "running release should be '$3'"
}

: > "$MOCK_LOG"
bash "$ROOT/scripts/deploy-compose.sh" v1 > "$WORK/output" 2>&1 || fail 'dry run should succeed'
bash "$ROOT/scripts/rollback-compose.sh" >> "$WORK/output" 2>&1 || fail 'rollback dry run should succeed'
! grep -q send-command "$MOCK_LOG" || fail 'dry run contacted EC2'
echo 'PASS: Dry runs do not contact EC2'

! deploy "v1;reboot" || fail 'invalid tag accepted'
! MOCK_ACCOUNT=999999999999 deploy v1 || fail 'wrong AWS account accepted'
! grep -q send-command "$MOCK_LOG" || fail 'rejected deployment contacted EC2'
echo 'PASS: Invalid tag and wrong AWS account rejected'

echo 2 > "$MOCK_LOG.misses"
! deploy v1 || fail 'missing image accepted without waiting'
echo 5 > "$MOCK_LOG.misses"
! MOCK_ECR_ERROR=AccessDenied IMAGE_WAIT_SECONDS=30 IMAGE_POLL_DELAY=0 deploy v1 || fail 'ECR error ignored'
[[ "$(cat "$MOCK_LOG.misses")" == 4 ]] || fail 'ECR error was retried'
! grep -q send-command "$MOCK_LOG" || fail 'deployment without images contacted EC2'
echo 2 > "$MOCK_LOG.misses"
IMAGE_WAIT_SECONDS=30 IMAGE_POLL_DELAY=0 bash "$ROOT/scripts/deploy-compose.sh" v1 > "$WORK/output" 2>&1 ||
  fail 'should wait for images'
grep -q 'Waiting for cloudlaunch-backend:v1' "$WORK/output" || fail 'wait not reported'
echo 'PASS: Waits for images only when asked, and stops on other ECR errors'

! rollback || fail 'rollback with nothing deployed should fail'
echo 'PASS: Rollback refused when nothing is deployed'

deploy v1 || fail 'first deployment'
expect_state v1 '' v1
TOKEN=$(cat "$STATE_DIR/admin_token")
[[ ${#TOKEN} -eq 32 && $(stat -c %a "$STATE_DIR/admin_token") == 600 ]] || fail 'admin password missing or readable by others'
deploy v2 || fail 'second deployment'
expect_state v2 v1 v2
deploy v2 || fail 'repeat deployment'
expect_state v2 v1 v2
[[ "$(cat "$STATE_DIR/admin_token")" == "$TOKEN" ]] || fail 'admin password changed between deployments'
! grep -q -- "$TOKEN" "$WORK/output" "$MOCK_LOG" || fail 'admin password was printed'
echo 'PASS: Deployments succeed and record the previous release'

! deploy bad3 || fail 'failed start should fail the deployment'
expect_state v2 v1 v2
! deploy sick3 || fail 'failed health check should fail the deployment'
expect_state v2 v1 v2
grep -q 'v2 was restored' "$WORK/output" || fail 'restore not reported'
echo 'PASS: Failed deployments restore the current release'

! deploy missing3 || fail 'missing image should fail the deployment'
expect_state v2 v1 v2
grep -q 'were not changed' "$WORK/output" || fail 'pull failure not reported'
echo 'PASS: Failed pull leaves production untouched'

rollback || fail 'rollback'
expect_state v1 '' v1
! rollback || fail 'second rollback should have no target'
rollback v2 || fail 'rollback to a named release'
expect_state v2 '' v2
! rollback never-deployed || fail 'unknown release accepted'
expect_state v2 '' v2
echo 'PASS: Manual rollback works and refuses unknown releases'

exec 8>"$LOCK_FILE"
flock -n 8
! deploy v4 || fail 'deployment ran while locked'
expect_state v2 '' v2
echo 'PASS: Concurrent deployment refused'

echo 'All Compose release tests passed.'
