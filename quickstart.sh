#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
mode=${1:-dev}
npm ci --ignore-scripts --no-fund --no-audit
make worker
exec node scripts/worker.mjs "$mode" "${2:-}"
