#!/usr/bin/env bash
# Copies environment variables from your local .env into the linked Vercel project.
# Values are piped straight to the Vercel CLI and never printed.
#
#   bash scripts/vercel-env.sh                                  # Production, everything but BETTER_AUTH_URL
#   bash scripts/vercel-env.sh --url https://your.app           # Production, also BETTER_AUTH_URL
#   bash scripts/vercel-env.sh --branch dev --db lineflow_dev \
#     --url https://lineflow-git-dev-….vercel.app               # Preview, only for the dev branch
#
# --branch   set the Preview variables of one Git branch instead of Production
# --db       database name to use instead of MONGODB_DB from .env (keeps test data apart)
# --url      the deployment's public URL, for BETTER_AUTH_URL
set -euo pipefail
cd "$(dirname "$0")/.."
VERCEL="npx --yes vercel@68.1.0"

BRANCH="" DB="" URL=""
while [ $# -gt 0 ]; do
  case "$1" in
    --branch) BRANCH=$2; shift 2 ;;
    --db) DB=$2; shift 2 ;;
    --url) URL=$2; shift 2 ;;
    http*) URL=$1; shift ;; # old form: bash scripts/vercel-env.sh https://your.app
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

if [ -n "$BRANCH" ]; then TARGET=(--environment preview --git-branch "$BRANCH"); LABEL="Preview ($BRANCH)"
else TARGET=(--environment production); LABEL="Production"; fi
echo "Target: $LABEL"

value_of() { # reads KEY from .env (handles optional quotes)
  local line
  line=$(grep -E "^$1=" .env | tail -1 || true)
  line=${line#*=}
  line=${line%\"}; line=${line#\"}
  printf '%s' "$line"
}

put() { # put NAME VALUE -> replaces it in the target environment
  local name=$1 value=$2
  if [ -z "$value" ]; then echo "skip   $name (empty)"; return; fi
  $VERCEL env rm "$name" "${TARGET[@]}" --confirm-name "$name" >/dev/null 2>&1 || true
  printf '%s' "$value" | $VERCEL env add "$name" "${TARGET[@]}" >/dev/null
  echo "set    $name"
}

for name in MONGODB_URI SMTP_USER SMTP_PASS SMTP_HOST SMTP_PORT SMTP_FROM GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET TURNSTILE_SITE_KEY TURNSTILE_SECRET_KEY; do
  put "$name" "$(value_of "$name")"
done
put MONGODB_DB "${DB:-$(value_of MONGODB_DB)}"

# Each environment gets its own auth secret (never reuse the development one).
if ! $VERCEL env ls "${TARGET[@]}" 2>/dev/null | grep -q BETTER_AUTH_SECRET; then
  put BETTER_AUTH_SECRET "$(node -e 'console.log(require("crypto").randomBytes(32).toString("base64url"))')"
else
  echo "keep   BETTER_AUTH_SECRET (already set)"
fi

if [ -n "$URL" ]; then put BETTER_AUTH_URL "$URL"; fi
echo "Done."
