#!/usr/bin/env bash
# Fails when raw form controls appear outside components/ui.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

matches=$(rg -n \
  --glob 'src/**/*.tsx' \
  --glob 'src/**/*.jsx' \
  --glob '!**/components/ui/**' \
  -e '<input\b' -e '<select\b' -e '<textarea\b' -e '<button\b' \
  || true)

if [[ -n "${matches}" ]]; then
  echo "Raw form controls found outside components/ui:"
  echo "${matches}"
  exit 1
fi

echo "No raw input/select/textarea/button outside components/ui."
