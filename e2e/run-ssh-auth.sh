#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || "$1" != http://* && "$1" != https://* ]]; then
  printf 'Usage: %s DISPOSABLE_GRPC_ENDPOINT\n' "$0" >&2
  exit 2
fi

test_dir=$(mktemp -d /tmp/kompress-ssh-e2e.XXXXXX)
agent_pid=
cleanup() {
  if [[ -n "$agent_pid" ]]; then kill "$agent_pid" 2>/dev/null || true; fi
  resolved=$(realpath -e "$test_dir" 2>/dev/null) || return
  if [[ "$resolved" == "$test_dir" && "$resolved" == /tmp/kompress-ssh-e2e.* ]]; then
    rm -rf -- "$resolved"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

unset SSH_AUTH_SOCK SSH_AGENT_PID
ssh-agent -a "$test_dir/agent.sock" -s > "$test_dir/agent.env"
agent_pid=$(sed -n 's/^SSH_AGENT_PID=\([0-9]*\);.*/\1/p' "$test_dir/agent.env")
[[ -n "$agent_pid" ]] || { printf 'Could not start disposable SSH agent\n' >&2; exit 1; }
export SSH_AUTH_SOCK="$test_dir/agent.sock"

ssh-keygen -q -t ed25519 -N '' -f "$test_dir/id_ed25519"
ssh-add "$test_dir/id_ed25519" >/dev/null 2>&1
ssh-add -T "$test_dir/id_ed25519.pub"

suffix=$(openssl rand -hex 6)
export KOMPRESS_E2E_SSH_RUN=yes
export KOMPRESS_E2E_SSH_USERNAME="ssh_test_$suffix"
export KOMPRESS_E2E_SSH_EMAIL="$KOMPRESS_E2E_SSH_USERNAME@example.test"
export KOMPRESS_E2E_SSH_PASSWORD
KOMPRESS_E2E_SSH_PASSWORD=$(openssl rand -hex 24)
export KOMPRESS_E2E_SSH_FINGERPRINT
KOMPRESS_E2E_SSH_FINGERPRINT=$(ssh-keygen -lf "$test_dir/id_ed25519.pub" | awk '{print $2}')
export GRPC_ENDPOINT="$1"
export KOMPRESS_E2E_OUTPUT_DIR="$test_dir/logs"

cd "$(dirname "$0")/.."
printf 'Testing new account %s against %s\n' "$KOMPRESS_E2E_SSH_USERNAME" "$GRPC_ENDPOINT"
if node_modules/.bin/wdio run e2e/wdio.conf.ts --spec e2e/specs/ssh-auth.spec.ts; then
  printf 'SSH sign-in test passed\n'
else
  status=$?
  if [[ -f "$test_dir/logs/wdio.log" ]]; then cat "$test_dir/logs/wdio.log" >&2; fi
  exit "$status"
fi
