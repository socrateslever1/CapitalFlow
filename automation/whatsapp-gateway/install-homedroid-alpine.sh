#!/bin/sh
# Instalador idempotente do CapitalFlow WhatsApp Gateway para ServerDroid / HomeDroid (Alpine + PRoot).
# Nao sobrescreve credenciais ou sessoes existentes em reinstalacoes/atualizacoes.
set -eu

INSTALL_DIR="${CF_WA_INSTALL_DIR:-/opt/cf-wa-gateway}"
DATA_DIR="${CF_WA_DATA_DIR:-/var/lib/cf-wa-gateway}"
PORT="${WA_GATEWAY_PORT:-3010}"
HOST="${WA_GATEWAY_HOST:-127.0.0.1}"
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"

echo "[cf-wa-gateway] Verificando dependencias Alpine (nodejs, npm)..."
if command -v apk >/dev/null 2>&1; then
  apk add --no-cache nodejs npm >/dev/null
fi

mkdir -p "$INSTALL_DIR" "$DATA_DIR/instances"
chmod 700 "$DATA_DIR"

cp "$SCRIPT_DIR/package.json" "$INSTALL_DIR/package.json"
cp "$SCRIPT_DIR/gateway-core.mjs" "$INSTALL_DIR/gateway-core.mjs"
cp "$SCRIPT_DIR/server.mjs" "$INSTALL_DIR/server.mjs"

echo "[cf-wa-gateway] Instalando dependencias Node (producao, sem Chromium)..."
cd "$INSTALL_DIR"
npm install --omit=dev --no-audit --no-fund

cat > /usr/local/bin/cf-wa-gateway <<SH
#!/bin/sh
export WA_GATEWAY_HOST="$HOST"
export WA_GATEWAY_PORT="$PORT"
export WA_GATEWAY_DATA_DIR="$DATA_DIR"
export NODE_ENV="production"
exec /usr/bin/node "$INSTALL_DIR/server.mjs"
SH
chmod +x /usr/local/bin/cf-wa-gateway

echo "[cf-wa-gateway] Instalacao concluida."
echo "  Para iniciar manualmente: cf-wa-gateway"
echo "  Escuta local segura: http://$HOST:$PORT"
echo "  Dados e sessoes isoladas por usuario: $DATA_DIR/instances/<instanceId>"
echo "  Na primeira execucao, a admin key e a key da instancia 'default' sao gravadas com permissao 600 em $DATA_DIR."
