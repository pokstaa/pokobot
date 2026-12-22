#!/usr/bin/env bash
set -Eeuo pipefail

REPO_URL="https://github.com/pokstaa/sol-scout-elite"
RUNNER_DIR="/opt/pokobot-runner"
RUNNER_USER="actions"
AGENT_USER="pokobot"
MODEL="qwen3:4b"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run with sudo: sudo bash bootstrap-runner.sh" >&2
  exit 1
fi
if ! grep -q '^ID=ubuntu$' /etc/os-release || ! grep -q '^VERSION_ID="24.04"$' /etc/os-release; then
  echo "This bootstrap requires Ubuntu 24.04." >&2
  exit 1
fi
if [[ "$(uname -m)" != "aarch64" && "$(uname -m)" != "arm64" ]]; then
  echo "This bootstrap requires ARM64/AArch64." >&2
  exit 1
fi
if [[ -d "$RUNNER_DIR/.runner" ]]; then
  echo "Runner already configured at $RUNNER_DIR. Refusing to overwrite it." >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git gh jq sudo build-essential python3 \
  libicu-dev libssl-dev libkrb5-3 zlib1g libgcc-s1 libstdc++6 \
  libnss3 libatk1.0-0 libatk-bridge2.0-0 libxkbcommon0 libxcomposite1 \
  libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2t64 libatspi2.0-0 \
  libxshmfence1 libgtk-3-0 libdrm2 libx11-xcb1 libxcb-dri3-0 libxss1 \
  libxext6 libx11-6 libxrender1 libpango-1.0-0 libcairo2 libfontconfig1 \
  libfreetype6 libglib2.0-0 libcups2 libdbus-1-3 libnspr4 libxcb1 fonts-liberation xdg-utils

if ! command -v node >/dev/null || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

# Local-only inference. Ollama listens on localhost; do not expose port 11434.
if ! command -v ollama >/dev/null; then
  curl -fsSL https://ollama.com/install.sh | sh
fi
mkdir -p /etc/systemd/system/ollama.service.d
cat >/etc/systemd/system/ollama.service.d/pokobot.conf <<'EOF'
[Service]
Environment="OLLAMA_NO_CLOUD=1"
Environment="OLLAMA_CONTEXT_LENGTH=32768"
Environment="OLLAMA_KV_CACHE_TYPE=q8_0"
Environment="OLLAMA_FLASH_ATTENTION=1"
Environment="OLLAMA_KEEP_ALIVE=-1"
Environment="OLLAMA_MAX_LOADED_MODELS=1"
Environment="OLLAMA_NUM_PARALLEL=1"
EOF
systemctl daemon-reload
systemctl enable --now ollama
systemctl restart ollama
ready=0
for attempt in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:11434/api/tags >/dev/null; then ready=1; break; fi
  if (( attempt % 10 == 0 )); then echo "Waiting for Ollama ($attempt/60)..."; fi
  sleep 2
done
if [[ "$ready" -ne 1 ]]; then
  echo "Ollama did not become ready." >&2
  exit 1
fi
ollama pull "$MODEL"
curl --fail --silent --show-error http://127.0.0.1:11434/api/generate \
  -H 'Content-Type: application/json' \
  -d '{"model":"qwen3:4b","prompt":"Reply with OK only.","stream":false,"keep_alive":-1}' \
  | jq -e '.response | type == "string" and length > 0' >/dev/null

# OpenCode auto-discovers models exposed by the local Ollama endpoint.
npm install --global @opencode/cli
command -v opencode
opencode --version

# Separate Linux identity: the coding agent must not read runner credentials.
getent group pokobot >/dev/null || groupadd --system pokobot
id "$AGENT_USER" >/dev/null 2>&1 || useradd --create-home --home-dir /home/pokobot --gid pokobot --shell /bin/bash "$AGENT_USER"
id "$RUNNER_USER" >/dev/null 2>&1 || useradd --create-home --home-dir /home/actions --shell /bin/bash "$RUNNER_USER"
usermod -aG pokobot "$RUNNER_USER"

# Download the current official ARM64 runner package.
mkdir -p "$RUNNER_DIR"
chown "$RUNNER_USER:$RUNNER_USER" "$RUNNER_DIR"
# shellcheck disable=SC2312
RUNNER_URL="$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | jq -r '.assets[] | select(.name | test("^actions-runner-linux-arm64-.*\\.tar\\.gz$")) | .browser_download_url' | head -n1)"
if [[ -z "$RUNNER_URL" || "$RUNNER_URL" == "null" ]]; then
  echo "Could not resolve the latest GitHub ARM64 runner release." >&2
  exit 1
fi
curl -fsSL "$RUNNER_URL" -o /tmp/pokobot-actions-runner.tar.gz
tar -xzf /tmp/pokobot-actions-runner.tar.gz -C "$RUNNER_DIR"
rm -f /tmp/pokobot-actions-runner.tar.gz
chown -R "$RUNNER_USER:$RUNNER_USER" "$RUNNER_DIR"
"$RUNNER_DIR/bin/installdependencies.sh"

printf 'Paste the short-lived GitHub runner registration token (hidden input): '
read -r -s RUNNER_TOKEN </dev/tty
printf '\n'
if [[ -z "$RUNNER_TOKEN" ]]; then
  echo "No runner registration token supplied." >&2
  exit 1
fi
# The child bash must expand these variables; they are intentionally literal in this parent shell.
# shellcheck disable=SC2016
runuser -u "$RUNNER_USER" -- env RUNNER_TOKEN="$RUNNER_TOKEN" bash -c '
  cd /opt/pokobot-runner
  ./config.sh --unattended --url "$1" --token "$RUNNER_TOKEN" \
    --name "pokobot-oci-arm64" --labels "pokobot-local,ollama" --work "_work"
' _ "$REPO_URL"
unset RUNNER_TOKEN

# Runner user can enter the workspace; the model user cannot read runner credentials.
chgrp pokobot "$RUNNER_DIR"
chmod 750 "$RUNNER_DIR"
mkdir -p "$RUNNER_DIR/_work"
chown "$RUNNER_USER:pokobot" "$RUNNER_DIR/_work"
chmod 2770 "$RUNNER_DIR/_work"
for private_file in .credentials .credentials_rsaparams .runner .service; do
  if [[ -f "$RUNNER_DIR/$private_file" ]]; then
    chown "$RUNNER_USER:$RUNNER_USER" "$RUNNER_DIR/$private_file"
    chmod 600 "$RUNNER_DIR/$private_file"
  fi
done

# Permit only the runner account to become the unprivileged agent or perform cleanup.
cat >/etc/sudoers.d/pokobot-runner <<'EOF'
actions ALL=(pokobot) NOPASSWD: ALL
actions ALL=(root) NOPASSWD: /usr/bin/pkill, /usr/bin/chown, /usr/bin/chgrp, /usr/bin/chmod, /usr/bin/find
EOF
chmod 0440 /etc/sudoers.d/pokobot-runner
visudo -cf /etc/sudoers.d/pokobot-runner

cd "$RUNNER_DIR"
./svc.sh install "$RUNNER_USER"
./svc.sh start

echo "POKOBOT local agent runner installed."
echo "Verify GitHub Settings > Actions > Runners shows pokobot-oci-arm64 as Idle."
echo "Verify local model with: ollama ps"
echo "Ollama is local-only; do not open TCP 11434 in your firewall."
