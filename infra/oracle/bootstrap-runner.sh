#!/usr/bin/env bash
set -Eeuo pipefail

REPO_URL="https://github.com/pokstaa/sol-scout-elite"
RUNNER_DIR="/opt/pokobot-runner"
RUNNER_USER="actions"
AGENT_USER="pokobot"
MODEL="qwen3:4b"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run this script with sudo: sudo bash bootstrap-runner.sh" >&2
  exit 1
fi

if ! grep -q '^ID=ubuntu
if [[ "$(uname -m)" != "aarch64" && "$(uname -m)" != "arm64" ]]; then
  echo "Expected an ARM64/AArch64 VM. Detected: $(uname -m)" >&2
  exit 1
fi

if [[ ! -d "$RUNNER_DIR/.runner" ]]; then
  printf 'Paste the short-lived GitHub runner registration token (never paste it into chat): '
  read -r -s RUNNER_TOKEN </dev/tty
  printf '\n'
  if [[ -z "$RUNNER_TOKEN" ]]; then
    echo "No runner token supplied." >&2
    exit 1
  fi
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git gh jq build-essential python3   libicu-dev libssl-dev libkrb5-3 zlib1g libgcc-s1 libstdc++6   libnss3 libatk1.0-0 libatk-bridge2.0-0 libxkbcommon0 libxcomposite1   libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2t64 libatspi2.0-0   libxshmfence1 libgtk-3-0 libdrm2 libx11-xcb1 libxcb-dri3-0 libxss1   libxext6 libx11-6 libxrender1 libpango-1.0-0 libcairo2 libfontconfig1   libfreetype6 libglib2.0-0

# Node 22 is used by the repository's existing GitHub Actions checks.
if ! command -v node >/dev/null || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

# Install Ollama locally. Cloud inference is explicitly disabled.
if ! command -v ollama >/dev/null; then
  curl -fsSL https://ollama.com/install.sh | sh
fi
mkdir -p /etc/systemd/system/ollama.service.d
cat >/etc/systemd/system/ollama.service.d/pokobot.conf <<'EOF'
[Service]
Environment="OLLAMA_NO_CLOUD=1"
Environment="OLLAMA_CONTEXT_LENGTH=65536"
Environment="OLLAMA_KEEP_ALIVE=-1"
Environment="OLLAMA_KV_CACHE_TYPE=q8_0"
Environment="OLLAMA_FLASH_ATTENTION=1"
Environment="OLLAMA_MAX_LOADED_MODELS=1"
Environment="OLLAMA_NUM_PARALLEL=1"
EOF
systemctl daemon-reload
systemctl enable --now ollama
for attempt in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:11434/api/tags >/dev/null; then break; fi
  sleep 2
done
curl -fsS http://127.0.0.1:11434/api/tags >/dev/null
ollama pull "$MODEL"
# Preload and retain the model in RAM; this uses local CPU/RAM, not a hosted API.
curl -fsS http://127.0.0.1:11434/api/generate \
  -H 'Content-Type: application/json' \
  -d '{"model":"qwen3:4b","keep_alive":-1}' >/dev/null

# Create an unprivileged identity for the model agent. It cannot read runner credentials.
getent group pokobot >/dev/null || groupadd --system pokobot
id "$AGENT_USER" >/dev/null 2>&1 || useradd --create-home --home-dir /home/pokobot --gid pokobot --shell /bin/bash "$AGENT_USER"

# Install the OpenCode CLI. Inference remains on the local Ollama endpoint.
npm install --global @opencode/cli
command -v opencode

# Register the GitHub Actions ARM64 runner. Registration token is short-lived.
if [[ ! -d "$RUNNER_DIR/.runner" ]]; then
  id "$RUNNER_USER" >/dev/null 2>&1 || useradd --create-home --home-dir /home/actions --shell /bin/bash "$RUNNER_USER"
  mkdir -p "$RUNNER_DIR"
  RUNNER_URL="$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | jq -r '.assets[] | select(.name | test("actions-runner-linux-arm64-.*\\.tar\\.gz$")) | .browser_download_url' | head -n1)"
  if [[ -z "$RUNNER_URL" || "$RUNNER_URL" == "null" ]]; then
    echo "Could not find the latest ARM64 GitHub Actions runner release." >&2
    exit 1
  fi
  curl -fsSL "$RUNNER_URL" -o /tmp/pokobot-actions-runner.tar.gz
  tar -xzf /tmp/pokobot-actions-runner.tar.gz -C "$RUNNER_DIR"
  rm -f /tmp/pokobot-actions-runner.tar.gz
  chown -R "$RUNNER_USER:$RUNNER_USER" "$RUNNER_DIR"
  usermod -aG pokobot "$RUNNER_USER"
  "$RUNNER_DIR/bin/installdependencies.sh"
  printf 'Paste the short-lived GitHub runner registration token (never paste it into chat): '
  read -r -s RUNNER_TOKEN </dev/tty
  printf '\\n'
  if [[ -z "$RUNNER_TOKEN" ]]; then
    echo "No runner token supplied." >&2
    exit 1
  fi
  runuser -u "$RUNNER_USER" -- env RUNNER_TOKEN="$RUNNER_TOKEN" bash -c '
    cd /opt/pokobot-runner
    ./config.sh --unattended --url "$1" --token "$RUNNER_TOKEN" \
      --name "pokobot-oci-arm64" --labels "pokobot-local,ollama" \
      --work "_work"
  ' _ "$REPO_URL"
  unset RUNNER_TOKEN
fi

# Share only the job workspace with the unprivileged agent; keep runner credentials private.
usermod -aG pokobot "$RUNNER_USER"
chgrp -R pokobot "$RUNNER_DIR"
chmod 750 "$RUNNER_DIR"
mkdir -p "$RUNNER_DIR/_work"
chgrp pokobot "$RUNNER_DIR/_work"
chmod 2770 "$RUNNER_DIR/_work"
for private_file in .credentials .credentials_rsaparams; do
  if [[ -f "$RUNNER_DIR/$private_file" ]]; then
    chmod 600 "$RUNNER_DIR/$private_file"
  fi
fi
cat >/etc/sudoers.d/pokobot-runner <<'EOF'
actions ALL=(root) NOPASSWD: /usr/bin/pkill, /usr/bin/chown, /usr/bin/chgrp, /usr/bin/chmod, /usr/bin/find
EOF
chmod 0440 /etc/sudoers.d/pokobot-runner
visudo -cf /etc/sudoers.d/pokobot-runner

# Install and start the runner service; no inbound Ollama port is opened.
cd "$RUNNER_DIR"
if ! systemctl list-unit-files | grep -q '^actions.runner.*pokobot'; then
  ./svc.sh install "$RUNNER_USER"
fi
./svc.sh stop || true
./svc.sh start

echo
echo "POKOBOT local agent runner installed."
echo "Check: sudo systemctl status ollama"
echo "Check: sudo systemctl status 'actions.runner*' (use the exact unit shown by systemctl)"
echo "Check model memory: ollama ps"
echo "Ollama is bound to localhost and cloud inference is disabled."
 /etc/os-release || ! grep -q '^VERSION_ID="24.04"
if [[ "$(uname -m)" != "aarch64" && "$(uname -m)" != "arm64" ]]; then
  echo "Expected an ARM64/AArch64 VM. Detected: $(uname -m)" >&2
  exit 1
fi

if [[ ! -d "$RUNNER_DIR/.runner" ]]; then
  printf 'Paste the short-lived GitHub runner registration token (never paste it into chat): '
  read -r -s RUNNER_TOKEN </dev/tty
  printf '\n'
  if [[ -z "$RUNNER_TOKEN" ]]; then
    echo "No runner token supplied." >&2
    exit 1
  fi
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git jq build-essential python3   libicu-dev libssl-dev libkrb5-3 zlib1g libgcc-s1 libstdc++6   libnss3 libatk1.0-0 libatk-bridge2.0-0 libxkbcommon0 libxcomposite1   libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2t64 libatspi2.0-0   libxshmfence1 libgtk-3-0 libdrm2 libx11-xcb1 libxcb-dri3-0 libxss1   libxext6 libx11-6 libxrender1 libpango-1.0-0 libcairo2 libfontconfig1   libfreetype6 libglib2.0-0

# Node 22 is used by the repository's existing GitHub Actions checks.
if ! command -v node >/dev/null || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

# Install Ollama locally. Cloud inference is explicitly disabled.
if ! command -v ollama >/dev/null; then
  curl -fsSL https://ollama.com/install.sh | sh
fi
mkdir -p /etc/systemd/system/ollama.service.d
cat >/etc/systemd/system/ollama.service.d/pokobot.conf <<'EOF'
[Service]
Environment="OLLAMA_NO_CLOUD=1"
Environment="OLLAMA_CONTEXT_LENGTH=65536"
Environment="OLLAMA_KEEP_ALIVE=-1"
Environment="OLLAMA_KV_CACHE_TYPE=q8_0"
Environment="OLLAMA_FLASH_ATTENTION=1"
Environment="OLLAMA_MAX_LOADED_MODELS=1"
Environment="OLLAMA_NUM_PARALLEL=1"
EOF
systemctl daemon-reload
systemctl enable --now ollama
for attempt in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:11434/api/tags >/dev/null; then break; fi
  sleep 2
done
curl -fsS http://127.0.0.1:11434/api/tags >/dev/null
ollama pull "$MODEL"
# Preload and retain the model in RAM; this uses local CPU/RAM, not a hosted API.
curl -fsS http://127.0.0.1:11434/api/generate \
  -H 'Content-Type: application/json' \
  -d '{"model":"qwen3:4b","keep_alive":-1}' >/dev/null

# Install the OpenCode CLI. Inference remains on the local Ollama endpoint.
npm install --global @opencode/cli
command -v opencode

# Register the GitHub Actions ARM64 runner. Registration token is short-lived.
if [[ ! -d "$RUNNER_DIR/.runner" ]]; then
  id "$RUNNER_USER" >/dev/null 2>&1 || useradd --create-home --home-dir /home/actions --shell /bin/bash "$RUNNER_USER"
  mkdir -p "$RUNNER_DIR"
  RUNNER_URL="$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | jq -r '.assets[] | select(.name | test("actions-runner-linux-arm64-.*\\.tar\\.gz$")) | .browser_download_url' | head -n1)"
  if [[ -z "$RUNNER_URL" || "$RUNNER_URL" == "null" ]]; then
    echo "Could not find the latest ARM64 GitHub Actions runner release." >&2
    exit 1
  fi
  curl -fsSL "$RUNNER_URL" -o /tmp/pokobot-actions-runner.tar.gz
  tar -xzf /tmp/pokobot-actions-runner.tar.gz -C "$RUNNER_DIR"
  rm -f /tmp/pokobot-actions-runner.tar.gz
  chown -R "$RUNNER_USER:$RUNNER_USER" "$RUNNER_DIR"
  "$RUNNER_DIR/bin/installdependencies.sh"
  runuser -u "$RUNNER_USER" -- env RUNNER_TOKEN="$RUNNER_TOKEN" bash -c '
    cd /opt/pokobot-runner
    ./config.sh --unattended --url "$1" --token "$RUNNER_TOKEN" \
      --name "pokobot-oci-arm64" --labels "pokobot-local,ollama" \
      --work "_work"
  ' _ "$REPO_URL"
  unset RUNNER_TOKEN
fi

# Install and start the runner service; no inbound Ollama port is opened.
cd "$RUNNER_DIR"
if ! systemctl list-unit-files | grep -q '^actions.runner.*pokobot'; then
  ./svc.sh install "$RUNNER_USER"
fi
./svc.sh start

echo
echo "POKOBOT local agent runner installed."
echo "Check: sudo systemctl status ollama"
echo "Check: sudo systemctl status 'actions.runner*' (use the exact unit shown by systemctl)"
echo "Check model memory: ollama ps"
echo "Ollama is bound to localhost and cloud inference is disabled."
 /etc/os-release; then
  echo "This bootstrap currently supports Ubuntu 24.04 ARM64 only." >&2
  exit 1
fi
if [[ "$(uname -m)" != "aarch64" && "$(uname -m)" != "arm64" ]]; then
  echo "Expected an ARM64/AArch64 VM. Detected: $(uname -m)" >&2
  exit 1
fi

if [[ ! -d "$RUNNER_DIR/.runner" ]]; then
  printf 'Paste the short-lived GitHub runner registration token (never paste it into chat): '
  read -r -s RUNNER_TOKEN </dev/tty
  printf '\n'
  if [[ -z "$RUNNER_TOKEN" ]]; then
    echo "No runner token supplied." >&2
    exit 1
  fi
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git jq build-essential python3   libicu-dev libssl-dev libkrb5-3 zlib1g libgcc-s1 libstdc++6   libnss3 libatk1.0-0 libatk-bridge2.0-0 libxkbcommon0 libxcomposite1   libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2t64 libatspi2.0-0   libxshmfence1 libgtk-3-0 libdrm2 libx11-xcb1 libxcb-dri3-0 libxss1   libxext6 libx11-6 libxrender1 libpango-1.0-0 libcairo2 libfontconfig1   libfreetype6 libglib2.0-0

# Node 22 is used by the repository's existing GitHub Actions checks.
if ! command -v node >/dev/null || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

# Install Ollama locally. Cloud inference is explicitly disabled.
if ! command -v ollama >/dev/null; then
  curl -fsSL https://ollama.com/install.sh | sh
fi
mkdir -p /etc/systemd/system/ollama.service.d
cat >/etc/systemd/system/ollama.service.d/pokobot.conf <<'EOF'
[Service]
Environment="OLLAMA_NO_CLOUD=1"
Environment="OLLAMA_CONTEXT_LENGTH=65536"
Environment="OLLAMA_KEEP_ALIVE=-1"
Environment="OLLAMA_KV_CACHE_TYPE=q8_0"
Environment="OLLAMA_FLASH_ATTENTION=1"
Environment="OLLAMA_MAX_LOADED_MODELS=1"
Environment="OLLAMA_NUM_PARALLEL=1"
EOF
systemctl daemon-reload
systemctl enable --now ollama
for attempt in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:11434/api/tags >/dev/null; then break; fi
  sleep 2
done
curl -fsS http://127.0.0.1:11434/api/tags >/dev/null
ollama pull "$MODEL"
# Preload and retain the model in RAM; this uses local CPU/RAM, not a hosted API.
curl -fsS http://127.0.0.1:11434/api/generate \
  -H 'Content-Type: application/json' \
  -d '{"model":"qwen3:4b","keep_alive":-1}' >/dev/null

# Install the OpenCode CLI. Inference remains on the local Ollama endpoint.
npm install --global @opencode/cli
command -v opencode

# Register the GitHub Actions ARM64 runner. Registration token is short-lived.
if [[ ! -d "$RUNNER_DIR/.runner" ]]; then
  id "$RUNNER_USER" >/dev/null 2>&1 || useradd --create-home --home-dir /home/actions --shell /bin/bash "$RUNNER_USER"
  mkdir -p "$RUNNER_DIR"
  RUNNER_URL="$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | jq -r '.assets[] | select(.name | test("actions-runner-linux-arm64-.*\\.tar\\.gz$")) | .browser_download_url' | head -n1)"
  if [[ -z "$RUNNER_URL" || "$RUNNER_URL" == "null" ]]; then
    echo "Could not find the latest ARM64 GitHub Actions runner release." >&2
    exit 1
  fi
  curl -fsSL "$RUNNER_URL" -o /tmp/pokobot-actions-runner.tar.gz
  tar -xzf /tmp/pokobot-actions-runner.tar.gz -C "$RUNNER_DIR"
  rm -f /tmp/pokobot-actions-runner.tar.gz
  chown -R "$RUNNER_USER:$RUNNER_USER" "$RUNNER_DIR"
  "$RUNNER_DIR/bin/installdependencies.sh"
  runuser -u "$RUNNER_USER" -- env RUNNER_TOKEN="$RUNNER_TOKEN" bash -c '
    cd /opt/pokobot-runner
    ./config.sh --unattended --url "$1" --token "$RUNNER_TOKEN" \
      --name "pokobot-oci-arm64" --labels "pokobot-local,ollama" \
      --work "_work"
  ' _ "$REPO_URL"
  unset RUNNER_TOKEN
fi

# Install and start the runner service; no inbound Ollama port is opened.
cd "$RUNNER_DIR"
if ! systemctl list-unit-files | grep -q '^actions.runner.*pokobot'; then
  ./svc.sh install "$RUNNER_USER"
fi
./svc.sh start

echo
echo "POKOBOT local agent runner installed."
echo "Check: sudo systemctl status ollama"
echo "Check: sudo systemctl status 'actions.runner*' (use the exact unit shown by systemctl)"
echo "Check model memory: ollama ps"
echo "Ollama is bound to localhost and cloud inference is disabled."
