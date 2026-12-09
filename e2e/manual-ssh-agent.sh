#!/usr/bin/env bash
set -euo pipefail

if [[ ! -t 0 ]]; then
  printf 'Run this script in an interactive terminal\n' >&2
  exit 2
fi

test_dir=$(mktemp -d /tmp/kompress-ssh-manual.XXXXXX)
agent_pid=
cleanup() {
  if [[ -n "$agent_pid" ]]; then kill "$agent_pid" 2>/dev/null || true; fi
  resolved=$(realpath -e "$test_dir" 2>/dev/null) || return
  if [[ "$resolved" == "$test_dir" && "$resolved" == /tmp/kompress-ssh-manual.* ]]; then
    rm -rf -- "$resolved"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

unset SSH_AUTH_SOCK SSH_AGENT_PID
ssh-agent -a "$test_dir/agent.sock" -s > "$test_dir/agent.env"
agent_pid=$(sed -n 's/^SSH_AGENT_PID=\([0-9]*\);.*/\1/p' "$test_dir/agent.env")
[[ -n "$agent_pid" ]] || { printf 'Could not start separate SSH agent\n' >&2; exit 1; }
export SSH_AUTH_SOCK="$test_dir/agent.sock"

ssh-keygen -q -t ed25519 -N '' -f "$test_dir/id_ed25519"
ssh-add "$test_dir/id_ed25519" >/dev/null 2>&1
ssh-add -T "$test_dir/id_ed25519.pub"

suffix=$(openssl rand -hex 4)
printf 'Agent socket: %s\n' "$SSH_AUTH_SOCK"
printf 'Suggested test username: ssh_test_%s\n' "$suffix"
printf 'Suggested test email: ssh_test_%s@example.test\n' "$suffix"
printf 'Key fingerprint: %s\n' "$(ssh-keygen -lf "$test_dir/id_ed25519.pub" | awk '{print $2}')"
printf 'Keep this terminal open while you register the key and sign in through the running GUI.\n'
read -r -p 'Press Enter after the GUI test to remove this agent and key. ' _
