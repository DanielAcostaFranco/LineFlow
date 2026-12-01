#!/usr/bin/env bash
# Copies production environment variables from your local .env into the linked Vercel project.
# Values are piped straight to the Vercel CLI and never printed.
#   bash scripts/vercel-env.sh                     # everything except BETTER_AUTH_URL
#   bash scripts/vercel-env.sh https://your.app    # also sets BETTER_AUTH_URL
set -euo pipefail
cd "$(dirname "$0")/.."
VERCEL="npx --yes vercel@68.1.0"

value_of() { # reads KEY from .env (handles optional quotes)
  local line
  line=$(grep -E "^$1=" .env | tail -1 || true)
  line=${line#*=}
  line=${line%\"}; line=${line#\"}
  printf '%s' "$line"
}

put() { # put NAME VALUE -> replaces it in the production environment
  local name=$1 value=$2
  if [ -z "$value" ]; then echo "skip   $name (empty in .env)"; return; fi
  $VERCEL env rm "$name" production --yes >/dev/null 2>&1 || true
  printf '%s' "$value" | $VERCEL env add "$name" production >/dev/null
  echo "set    $name"
}

for name in MONGODB_URI MONGODB_DB SMTP_USER SMTP_PASS SMTP_HOST SMTP_PORT SMTP_FROM GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET TURNSTILE_SITE_KEY TURNSTILE_SECRET_KEY; do
  put "$name" "$(value_of "$name")"
done

# Production gets its own auth secret (never reuse the development one).
if ! $VERCEL env ls production 2>/dev/null | grep -q BETTER_AUTH_SECRET; then
  put BETTER_AUTH_SECRET "$(node -e 'console.log(require("crypto").randomBytes(32).toString("base64url"))')"
else
  echo "keep   BETTER_AUTH_SECRET (already set)"
fi

if [ "${1:-}" != "" ]; then put BETTER_AUTH_URL "$1"; fi
echo "Done."
