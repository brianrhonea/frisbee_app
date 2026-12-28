#!/usr/bin/env bash
# Usage: check-prod-render.sh <environment> <rendered-service.yaml>
#
# Run by _deploy-api.yml on the file it is about to hand to Cloud Run, after
# envsubst. For prod it fails unless the file sets ACCOUNT_GATE_MODE to
# "enforce" and ENFORCE_APP_CHECK to "true". This checks the file that is
# really deployed: a rollback or an old `ref` brings that commit's own
# service.yaml, which the repository variables do not control.
# Other environments pass without a check.
set -u
env="${1:-}"; file="${2:-}"
[ -n "$env" ] && [ -f "$file" ] || { echo "usage: $0 <environment> <rendered-service.yaml>" >&2; exit 2; }
[ "$env" = prod ] || exit 0

# Value of the env entry `- name: <NAME>` (the next `value:` line), unquoted.
env_value() {
  awk -v want="$1" '
    $0 ~ "^[ \t]*-[ \t]*name:[ \t]*\"?" want "\"?[ \t]*$" { found = 1; next }
    found && /^[ \t]*#/ { next }
    found && /^[ \t]*value:/ {
      v = $0; sub(/^[ \t]*value:[ \t]*/, "", v); sub(/[ \t]+#.*$/, "", v)
      gsub(/^["\047]|["\047]$/, "", v); print v; exit
    }
    found { exit }
  ' "$file"
}

fail=0
gate=$(env_value ACCOUNT_GATE_MODE)
appcheck=$(env_value ENFORCE_APP_CHECK)
if [ "$gate" != enforce ]; then
  echo "::error::Refusing to deploy to production: the rendered service.yaml sets ACCOUNT_GATE_MODE to '${gate:-unset}', not 'enforce'. A rollback or older ref carries its own service.yaml; use the traffic switch in apps/api/DEPLOY.md instead."
  fail=1
fi
if [ "$appcheck" != true ]; then
  echo "::error::Refusing to deploy to production: the rendered service.yaml sets ENFORCE_APP_CHECK to '${appcheck:-unset}', not 'true'."
  fail=1
fi
exit "$fail"
