#!/usr/bin/env bash
set -euo pipefail

# goState Remote Agent Installer for Ubuntu / Debian
# Usage:
#   sudo bash deploy/install-vps-agent.sh \
#     --backend-url https://gostate.suaempresa.com \
#     --token SEU_AGENT_TOKEN \
#     --max-concurrent 4 \
#     --mode docker

MODE="docker"
BACKEND_URL="${BACKEND_URL:-}"
AGENT_TOKEN="${AGENT_TOKEN:-}"
MAX_CONCURRENT="${AGENT_MAX_CONCURRENT:-3}"
BROWSERS="${PLAYWRIGHT_BROWSERS:-chromium}"
HOST_TYPE="${AGENT_HOST_TYPE:-vps}"
INSTALL_DIR="${GOSTATE_AGENT_DIR:-/opt/gostate-agent}"
REPO_URL="${GOSTATE_REPO_URL:-}"

usage() {
  cat <<EOF
Uso: $0 --backend-url <URL> --token <TOKEN> [opções]

Opções:
  --backend-url <URL>       URL do backend central goState (obrigatório)
  --token <TOKEN>           Token do agente provisionado no Admin (obrigatório)
  --max-concurrent <N>      Execuções simultâneas (padrão: 3)
  --browsers <LIST>         Browsers Playwright: chromium | "chromium firefox" (padrão: chromium)
  --mode <docker|node>      Modo de instalação (padrão: docker)
  --dir <PATH>              Diretório de instalação (padrão: /opt/gostate-agent)
  --repo-url <GIT_URL>      URL do repositório caso execute fora do código-fonte local
  -h, --help                Exibe esta ajuda
EOF
  exit 1
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --backend-url) BACKEND_URL="${2:-}"; shift 2 ;;
    --token) AGENT_TOKEN="${2:-}"; shift 2 ;;
    --max-concurrent) MAX_CONCURRENT="${2:-3}"; shift 2 ;;
    --browsers) BROWSERS="${2:-chromium}"; shift 2 ;;
    --mode) MODE="${2:-docker}"; shift 2 ;;
    --dir) INSTALL_DIR="${2:-/opt/gostate-agent}"; shift 2 ;;
    --repo-url) REPO_URL="${2:-}"; shift 2 ;;
    -h|--help) usage ;;
    *) echo "Opção desconhecida: $1"; usage ;;
  esac
done

if [[ -z "$BACKEND_URL" || -z "$AGENT_TOKEN" ]]; then
  echo "Erro: --backend-url e --token são obrigatórios."
  usage
fi

if [[ "$EUID" -ne 0 ]]; then
  echo "Erro: execute como root (sudo)."
  exit 1
fi

if [[ ! -f /etc/debian_version ]]; then
  echo "Aviso: este script foi validado para Ubuntu/Debian."
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

prepare_source() {
  if [[ -f "$ROOT_DIR/agent/package.json" ]]; then
    mkdir -p "$INSTALL_DIR"
    cp -a "$ROOT_DIR/agent/." "$INSTALL_DIR/"
  elif [[ -n "$REPO_URL" ]]; then
    apt-get update -y
    apt-get install -y git
    local tmp_clone
    tmp_clone="$(mktemp -d)"
    git clone --depth 1 "$REPO_URL" "$tmp_clone"
    mkdir -p "$INSTALL_DIR"
    cp -a "$tmp_clone/agent/." "$INSTALL_DIR/"
    rm -rf "$tmp_clone"
  else
    echo "Erro: código-fonte do agente não encontrado em $ROOT_DIR/agent. Informe --repo-url."
    exit 1
  fi
}

write_env_file() {
  cat > "$INSTALL_DIR/.env" <<EOF
BACKEND_URL=$BACKEND_URL
AGENT_TOKEN=$AGENT_TOKEN
AGENT_MAX_CONCURRENT=$MAX_CONCURRENT
AGENT_HOST_TYPE=$HOST_TYPE
NODE_ENV=production
PLAYWRIGHT_BROWSERS_PATH=/root/.cache/ms-playwright
TZ=America/Sao_Paulo
EOF
  chmod 600 "$INSTALL_DIR/.env"
}

install_docker_mode() {
  if ! command -v docker >/dev/null 2>&1; then
    echo "[goState] Instalando Docker Engine e Compose plugin..."
    apt-get update -y
    apt-get install -y ca-certificates curl gnupg
    curl -fsSL https://get.docker.com | sh
    systemctl enable --now docker
  fi

  prepare_source
  write_env_file

  cd "$INSTALL_DIR"
  echo "[goState] Construindo imagem gostate-agent..."
  docker build -t gostate-agent:remote .

  docker rm -f gostate-agent >/dev/null 2>&1 || true
  docker run -d \
    --name gostate-agent \
    --restart unless-stopped \
    --init \
    --shm-size=2gb \
    --env-file "$INSTALL_DIR/.env" \
    gostate-agent:remote

  echo "[goState] Agente Docker iniciado! Logs: docker logs -f gostate-agent"
}

install_node_mode() {
  if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 20 ]]; then
    echo "[goState] Instalando Node.js 20..."
    apt-get update -y
    apt-get install -y ca-certificates curl gnupg
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y nodejs
  fi

  prepare_source
  write_env_file

  cd "$INSTALL_DIR"
  npm ci
  npx playwright install --with-deps $BROWSERS
  npm run build

  cat > /etc/systemd/system/gostate-agent.service <<EOF
[Unit]
Description=goState Playwright Execution Agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$INSTALL_DIR
EnvironmentFile=$INSTALL_DIR/.env
ExecStart=/usr/bin/node $INSTALL_DIR/dist/agent.js
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

  systemctl daemon-reload
  systemctl enable --now gostate-agent
  echo "[goState] Serviço systemd gostate-agent iniciado! Logs: journalctl -u gostate-agent -f"
}

case "$MODE" in
  docker) install_docker_mode ;;
  node) install_node_mode ;;
  *) echo "Modo inválido: $MODE (use docker ou node)"; exit 1 ;;
esac
