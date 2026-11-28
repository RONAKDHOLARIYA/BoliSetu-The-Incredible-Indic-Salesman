#!/usr/bin/env bash
set -euo pipefail

# Ubuntu 22.04/24.04 deployment script for BoliSetu -> https://bolisetu.alphadevinfotech.com/
DOMAIN="${DOMAIN:-bolisetu.alphadevinfotech.com}"
APP_DIR="${APP_DIR:-/opt/bolisetu}"
REPO_URL="${REPO_URL:-https://github.com/RONAKDHOLARIYA/BoliSetu-The-Incredible-Indic-Salesman.git}"
PROXY_TYPE="${PROXY_TYPE:-nginx}" # "nginx" or "caddy"

echo "==> Installing prerequisites (git, curl, docker, compose)..."
sudo apt-get update -y
sudo apt-get install -y git curl ca-certificates gnupg

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
fi

if ! docker compose version >/dev/null 2>&1; then
  sudo apt-get install -y docker-compose-plugin
fi

echo "==> Cloning or updating repository in ${APP_DIR}..."
if [ ! -d "${APP_DIR}/.git" ]; then
  sudo mkdir -p "${APP_DIR}"
  sudo chown -R "$USER":"$USER" "${APP_DIR}"
  git clone "${REPO_URL}" "${APP_DIR}"
else
  git -C "${APP_DIR}" pull --ff-only
fi

cd "${APP_DIR}"

echo "==> Building and starting BoliSetu container on 127.0.0.1:3000..."
if [ -n "${SARVAM_API_KEY:-}" ]; then
  echo "Using SARVAM_API_KEY from current shell environment."
elif [ -f "${APP_DIR}/.env" ]; then
  echo "Using optional .env file present in ${APP_DIR}."
else
  echo "No SARVAM_API_KEY set; container will boot cleanly in Zero-Key Demo Mode."
fi

sudo -E docker compose up -d --build

if [ "${PROXY_TYPE}" = "caddy" ]; then
  echo "==> Configuring Caddy with automatic HTTPS for ${DOMAIN}..."
  if ! command -v caddy >/dev/null 2>&1; then
    sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
    sudo apt-get update -y && sudo apt-get install -y caddy
  fi
  sudo cp "${APP_DIR}/deploy/Caddyfile" /etc/caddy/Caddyfile
  sudo systemctl reload caddy
else
  echo "==> Configuring Nginx + Certbot TLS for ${DOMAIN}..."
  sudo apt-get install -y nginx certbot python3-certbot-nginx
  # Install HTTP-only block first if cert does not exist yet so certbot can issue TLS cleanly
  if [ ! -f "/etc/letsencrypt/live/${DOMAIN}/fullchain.pem" ]; then
    sudo tee "/etc/nginx/sites-available/${DOMAIN}" >/dev/null <<EOF
server {
    listen 80;
    server_name ${DOMAIN};

    client_max_body_size 25M;

    location /ws/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
    sudo ln -sf "/etc/nginx/sites-available/${DOMAIN}" "/etc/nginx/sites-enabled/${DOMAIN}"
    sudo nginx -t && sudo systemctl reload nginx
    echo "==> Requesting Let's Encrypt SSL certificate for ${DOMAIN}..."
    sudo certbot --nginx -d "${DOMAIN}" --non-interactive --agree-tos --register-unsafely-without-email --redirect || \
      echo "Certbot needs DNS A record for ${DOMAIN} pointing to this server first."
  else
    sudo cp "${APP_DIR}/deploy/nginx-bolisetu.conf" "/etc/nginx/sites-available/${DOMAIN}"
    sudo ln -sf "/etc/nginx/sites-available/${DOMAIN}" "/etc/nginx/sites-enabled/${DOMAIN}"
    sudo nginx -t && sudo systemctl reload nginx
  fi
fi

echo "==> Done! Verify health:"
curl -fsS http://127.0.0.1:3000/api/health && echo ""
