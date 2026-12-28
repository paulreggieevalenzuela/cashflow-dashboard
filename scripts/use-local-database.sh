#!/usr/bin/env bash
# Point localhost (.env.local) at fcm-nonprod, the staging database.
#
#   yarn db:local:nonprod
#
# - Gets the fcm-nonprod pooled string with the Neon CLI (npx neonctl); it is
#   never printed.
# - Keeps the old .env.local as .env.local.dentdb-backup (owner-only, gitignored).
# - Refuses while fcm-production is still empty, because the production copy
#   (yarn db:move:3-production) reads DentDB from .env.local.
# - Restart `yarn dev` afterwards.
set -euo pipefail

for dir in /opt/homebrew/opt/libpq/bin /usr/local/opt/libpq/bin /Applications/Postgres.app/Contents/Versions/latest/bin; do
  [[ -d "$dir" ]] && PATH="$dir:$PATH"
done
export PATH

PROD_PROJECT=green-snow-15534341      # fcm-production
NONPROD_PROJECT=odd-mouse-18536302    # fcm-nonprod

[[ -f .env.local ]] || { echo "Run this from the Cashflow folder (.env.local not found)." >&2; exit 1; }
command -v npx >/dev/null 2>&1 || { echo "npx not found." >&2; exit 1; }
command -v psql >/dev/null 2>&1 || { echo "psql not found (yarn db:move:1-install-tools)." >&2; exit 1; }

neon() {
  npx -y neonctl@latest connection-string --project-id "$1" \
    --database-name neondb --role-name neondb_owner "${@:2}" 2>/dev/null | grep -E '^postgres' | tail -n1
}

prod="$(neon "$PROD_PROJECT")"
[[ -n "$prod" ]] || { echo "Could not get the fcm-production string from Neon (run: npx neonctl auth)." >&2; exit 1; }
tables="$(psql "$prod" -X -qAt -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';")"
if [[ "$tables" == "0" ]]; then
  echo "fcm-production is still empty. Run yarn db:move:3-production first (it needs DentDB in .env.local)." >&2
  exit 1
fi

nonprod="$(neon "$NONPROD_PROJECT" --pooled)"
[[ "$nonprod" == *"-pooler."* ]] || { echo "Could not get the fcm-nonprod pooled string from Neon." >&2; exit 1; }

umask 077
[[ -f .env.local.dentdb-backup ]] || cp .env.local .env.local.dentdb-backup

NEW_URL="$nonprod" node -e '
const fs = require("fs");
const lines = fs.readFileSync(".env.local", "utf8").split("\n");
let done = false;
const out = lines.map((l) => {
  if (/^DATABASE_URL=/.test(l)) { done = true; return `DATABASE_URL="${process.env.NEW_URL}"`; }
  return l;
});
if (!done) out.push(`DATABASE_URL="${process.env.NEW_URL}"`);
fs.writeFileSync(".env.local", out.join("\n"));
'
echo "Localhost now uses fcm-nonprod. Old file kept as .env.local.dentdb-backup. Restart yarn dev."
