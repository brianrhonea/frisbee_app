#!/usr/bin/env bash
# Text alerts when the backend goes down or misbehaves (Google Cloud
# Monitoring, free SMS channel). Run once per project from a shell with
# gcloud signed in as a project owner:
#
#   firebase/scripts/monitoring/setup-alerts.sh dev  +15551234567
#   firebase/scripts/monitoring/setup-alerts.sh prod +15551234567
#
# The phone number is only passed to Google; it's never written to the
# repo. Re-running is safe: things that already exist are skipped.
# See firebase/docs/monitoring.md.
set -euo pipefail

env_name="${1:-}"
phone="${2:-}"
case "$env_name" in
  dev) project="frisbee-app-brianrhonea-dev"; default_site="dev.stall10.app" ;;
  prod) project="frisbee-app-brianrhonea"; default_site="stall10.app" ;;
  *) echo "usage: $0 dev|prod +1XXXXXXXXXX" >&2; exit 2 ;;
esac
if [[ ! "$phone" =~ ^\+[0-9]{8,15}$ ]]; then
  echo "Give the phone number in E.164 form, like +15551234567." >&2
  exit 2
fi

# What the uptime checks hit. The website is on Vercel (SITE_HOST); the API
# is the Cloud Run service "api" (API_HOST, default: the service's own
# run.app address, so deploy the API before running this).
SITE_HOST="${SITE_HOST:-$default_site}"
API_REGION="${API_REGION:-us-central1}"
API_HOST="${API_HOST:-}"

# Thresholds: raise them as real traffic grows.
ERRORS_PER_5MIN="${ERRORS_PER_5MIN:-10}"        # function 5xx responses
REQUESTS_PER_5MIN="${REQUESTS_PER_5MIN:-3000}"  # all function invocations
READS_PER_5MIN="${READS_PER_5MIN:-100000}"      # Firestore document reads
MUTES_PER_HOUR="${MUTES_PER_HOUR:-10}"          # rate-limit mutes

# Everything below goes into sed and gcloud, so only plain values pass.
for n in ERRORS_PER_5MIN REQUESTS_PER_5MIN READS_PER_5MIN MUTES_PER_HOUR; do
  if [[ ! "${!n}" =~ ^[1-9][0-9]*$ ]]; then echo "$n must be a whole number above 0." >&2; exit 2; fi
done
host_re='^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$'

here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
g() { gcloud --project "$project" --quiet "$@"; }

echo "== $project"
g services enable monitoring.googleapis.com logging.googleapis.com >/dev/null

# --- SMS channel --------------------------------------------------------------
channel=$(g beta monitoring channels list \
  --filter="type=\"sms\" AND labels.number=\"$phone\"" --format="value(name)" | head -1)
if [ -z "$channel" ]; then
  channel=$(g beta monitoring channels create --type=sms \
    --display-name="Text alerts" --channel-labels="number=$phone" \
    --format="value(name)")
  g beta monitoring channels send-verification-code "$channel"
  read -r -p "Enter the code Google just texted you: " code
  g beta monitoring channels verify "$channel" --verification-code="$code"
fi
echo "SMS channel: $channel"

# --- Uptime checks ------------------------------------------------------------
make_uptime() { # name host path
  local id
  id=$(g monitoring uptime list-configs --filter="displayName=\"$1\"" \
    --format="value(name)" | head -1)
  if [ -z "$id" ]; then
    id=$(g monitoring uptime create "$1" --resource-type=uptime-url \
      --resource-labels="host=$2,project_id=$project" --path="$3" \
      --protocol=https --period=5 --timeout=10 --format="value(name)")
  fi
  # Runs inside $(...), where set -e doesn't stop the script: fail loudly here.
  [ -n "$id" ] || { echo "Could not create the uptime check \"$1\"." >&2; exit 1; }
  basename "$id"
}
if [ -z "$API_HOST" ]; then
  api_url=$(g run services describe api --region "$API_REGION" \
    --format="value(status.url)" 2>/dev/null || true)
  if [ -z "$api_url" ]; then
    echo "No Cloud Run service \"api\" in $project ($API_REGION). Deploy the API first (apps/api/DEPLOY.md) or set API_HOST." >&2
    exit 1
  fi
  API_HOST="${api_url#https://}"
fi
for h in SITE_HOST API_HOST; do
  if [[ ! "${!h}" =~ $host_re ]]; then echo "$h must be a host name, like example.com (got: ${!h})." >&2; exit 2; fi
done
echo "Website: https://$SITE_HOST/   API: https://$API_HOST/health"
site_check=$(make_uptime "Website up" "$SITE_HOST" "/")
api_check=$(make_uptime "API health" "$API_HOST" "/health")
if [ -z "$site_check" ] || [ -z "$api_check" ]; then echo "Uptime checks missing; stopping before the alert policies." >&2; exit 1; fi

# --- Log-based metric: rate-limit mutes (functions/src/api) -------------------
if ! g logging metrics describe rate_limit_mutes >/dev/null 2>&1; then
  g logging metrics create rate_limit_mutes \
    --description="Users muted for flooding (functions/src/api)" \
    --log-filter='jsonPayload.message="Rate limit hit; muting"'
fi

# --- Alert policies -----------------------------------------------------------
policy() { # template, then KEY=VALUE substitutions
  local file="$here/policies/$1.json" out="$tmp/$1.json" name
  cp "$file" "$out"
  shift
  for kv in "CHANNEL=$channel" "$@"; do
    # -i.bak works with both GNU and macOS sed.
    sed -i.bak "s|\${${kv%%=*}}|${kv#*=}|g" "$out"
  done
  name=$(sed -n 's/.*"displayName": *"\([^"]*\)".*/\1/p' "$out" | head -1)
  if [ -n "$(g alpha monitoring policies list --filter="displayName=\"$name\"" --format="value(name)")" ]; then
    echo "Policy exists: $name"
  else
    g alpha monitoring policies create --policy-from-file="$out" >/dev/null
    echo "Policy created: $name"
  fi
}
policy uptime NAME="Website down" CHECK="$site_check"
policy uptime NAME="API down" CHECK="$api_check"
policy function-errors THRESHOLD="$ERRORS_PER_5MIN"
policy function-flood THRESHOLD="$REQUESTS_PER_5MIN"
policy firestore-reads THRESHOLD="$READS_PER_5MIN"
policy mutes THRESHOLD="$MUTES_PER_HOUR"

echo "Done. Test it: see firebase/docs/monitoring.md."
