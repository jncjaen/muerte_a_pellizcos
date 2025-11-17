#!/bin/sh
# Generate a self-signed certificate for the nginx proxy.
# Usage: ./scripts/generate-self-signed-cert.sh [domain]
# Requires openssl on your host system.

set -e

DOMAIN=${1:-localhost}
CERT_DIR="$(cd "$(dirname "$0")/.." && pwd)/nginx/certs"
CERT_FILE="$CERT_DIR/selfsigned.crt"
KEY_FILE="$CERT_DIR/selfsigned.key"
DAYS=${SSL_DAYS:-365}

mkdir -p "$CERT_DIR"

echo "Generating self-signed certificate for $DOMAIN ($DAYS days)..."
openssl req \
  -x509 -nodes -days "$DAYS" \
  -newkey rsa:4096 \
  -keyout "$KEY_FILE" \
  -out "$CERT_FILE" \
  -subj "/CN=$DOMAIN" >/dev/null 2>&1

echo "Certificate: $CERT_FILE"
echo "Key        : $KEY_FILE"
echo "Done."
