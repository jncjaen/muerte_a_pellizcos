#!/bin/sh
set -e

ENABLE_HTTPS=${ENABLE_HTTPS:-false}
SSL_CERT_FILE=${SSL_CERT_FILE:-/etc/nginx/certs/selfsigned.crt}
SSL_KEY_FILE=${SSL_KEY_FILE:-/etc/nginx/certs/selfsigned.key}
SSL_DAYS=${SSL_DAYS:-365}
SSL_SUBJECT=${SSL_SUBJECT:-/CN=${DOMAIN:-localhost}}
TEMPLATE_DIR=/etc/nginx/templates
TARGET_CONF=/etc/nginx/nginx.conf

mkdir -p /etc/nginx/certs

if [ "$ENABLE_HTTPS" = "true" ]; then
  if ! command -v openssl >/dev/null 2>&1; then
    echo "[proxy] Installing openssl..."
    apk add --no-cache openssl >/dev/null
  fi

  if [ ! -f "$SSL_CERT_FILE" ] || [ ! -f "$SSL_KEY_FILE" ]; then
    echo "[proxy] Generating self-signed certificate..."
    openssl req \
      -x509 -nodes -days "$SSL_DAYS" \
      -newkey rsa:4096 \
      -keyout "$SSL_KEY_FILE" \
      -out "$SSL_CERT_FILE" \
      -subj "$SSL_SUBJECT" >/dev/null 2>&1
  fi

  if [ ! -f "$SSL_CERT_FILE" ] || [ ! -f "$SSL_KEY_FILE" ]; then
    echo "[proxy] Failed to create certificate files" >&2
    exit 1
  fi

  sed \
    -e "s#__SSL_CERT_FILE__#$SSL_CERT_FILE#g" \
    -e "s#__SSL_KEY_FILE__#$SSL_KEY_FILE#g" \
    "$TEMPLATE_DIR/nginx-https.conf" > "$TARGET_CONF"
  echo "[proxy] HTTPS mode enabled. Serving on 443 with self-signed certificate."
else
  cp "$TEMPLATE_DIR/nginx-http.conf" "$TARGET_CONF"
  echo "[proxy] HTTP mode enabled. Serving on 80 only."
fi

exec nginx -g "daemon off;"
