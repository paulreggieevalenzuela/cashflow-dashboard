#!/usr/bin/env bash
# Copy the Cashflow database from the current Neon project (DentDB, US East)
# to the new ones: fcm-production and fcm-nonprod (Singapore).
#
#   ./scripts/move-database.sh                 # copy to both new databases
#   ./scripts/move-database.sh --nonprod-only  # copy to fcm-nonprod only
#   ./scripts/move-database.sh --prod-only     # copy to fcm-production only
#   ./scripts/move-database.sh --check         # only compare row counts again
#
# - The OLD database is read from DATABASE_URL in .env.local (as it is now).
# - The NEW connection strings are fetched with the Neon CLI (npx neonctl):
#   the first time it opens the browser to sign in to Neon. If that does not
#   work, they are asked for and typed hidden (Neon -> Connect).
# - Pooled or direct strings both work: "-pooler" is removed for the copy.
# - No connection string is ever printed or saved.
# - Needs pg_dump / pg_restore / psql 18 or newer (Neon runs Postgres 18):
#     brew install libpq && echo 'export PATH="/opt/homebrew/opt/libpq/bin:$PATH"' >> ~/.zshrc
# - Refuses to restore into a database that already has tables.
# - The dump file contains patient data: it is written with owner-only
#   permissions to ~/CashflowBackups. Keep it off shared PCs and out of Git.
set -euo pipefail

direct() { printf '%s' "$1" | sed -e 's/-pooler\././'; }

# Homebrew's libpq is "keg-only": add it to PATH for this run.
for dir in /opt/homebrew/opt/libpq/bin /usr/local/opt/libpq/bin /Applications/Postgres.app/Contents/Versions/latest/bin; do
  [[ -d "$dir" ]] && PATH="$dir:$PATH"
done
export PATH

PROD_PROJECT=green-snow-15534341      # fcm-production (Singapore)
NONPROD_PROJECT=odd-mouse-18536302    # fcm-nonprod (Singapore)

mode="both"
case "${1:-}" in
  --nonprod-only) mode="nonprod" ;;
  --prod-only) mode="prod" ;;
  --check) mode="check" ;;
  "") ;;
  *) echo "Unknown option: $1" >&2; exit 1 ;;
esac

need() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "$1 not found. Run: brew install libpq (and add it to PATH)." >&2
    exit 1
  }
}
need pg_dump; need pg_restore; need psql

major=$(pg_dump --version | sed -E 's/[^0-9]*([0-9]+).*/\1/')
if [[ "$major" -lt 18 ]]; then
  echo "pg_dump $major is too old for Postgres 18. Install libpq 18 or newer." >&2
  exit 1
fi

if [[ ! -f .env.local ]]; then
  echo "Run this from the Cashflow folder (.env.local not found)." >&2
  exit 1
fi
OLD="${OLD_DATABASE_URL:-}"
[[ -z "$OLD" ]] && OLD="$(grep -E '^DATABASE_URL=' .env.local | head -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
: "${OLD:?DATABASE_URL is not set in .env.local}"
OLD="$(direct "$OLD")"
# The source must be DentDB (endpoint ep-late-poetry-...), never a new project.
DENTDB_ENDPOINT="ep-late-poetry-aye7826c"
if [[ "$OLD" != *"@$DENTDB_ENDPOINT"* ]]; then
  echo "DATABASE_URL in .env.local is not DentDB, so it can't be the source of the copy." >&2
  echo "Put the DentDB string back in .env.local for this run (or set OLD_DATABASE_URL)." >&2
  exit 1
fi

# A project's connection string from the Neon CLI (never printed), or typed.
neon_string() {
  local project="$1" label="$2" value=""
  if command -v npx >/dev/null 2>&1; then
    value="$(npx -y neonctl@latest connection-string --project-id "$project" \
      --database-name neondb --role-name neondb_owner 2>/dev/null | grep -E '^postgres' | tail -n1 || true)"
  fi
  if [[ -z "$value" ]]; then
    read -rsp "$label connection string (Neon -> Connect): " value; echo >&2
  fi
  printf '%s' "$value"
}

# Sign in to the Neon CLI first, in the foreground, so its browser sign-in
# can finish (it listens on 127.0.0.1 until you click Authorize).
if command -v npx >/dev/null 2>&1 && [[ ! -s "$HOME/.config/neonctl/credentials.json" ]]; then
  echo "Signing in to Neon: a browser window opens. Click Authorize, then come back here."
  npx -y neonctl@latest auth || echo "Neon sign-in did not finish; you will be asked for the strings instead." >&2
fi

PROD=""; NONPROD=""
if [[ "$mode" != "nonprod" ]]; then PROD="$(direct "$(neon_string "$PROD_PROJECT" fcm-production)")"; fi
if [[ "$mode" != "prod" ]]; then NONPROD="$(direct "$(neon_string "$NONPROD_PROJECT" fcm-nonprod)")"; fi

# host + database name, never the password
host() { printf '%s' "$1" | sed -E 's#.*@([^?]+).*#\1#'; }
if [[ "$(host "$OLD")" == "$(host "$PROD")" || "$(host "$OLD")" == "$(host "$NONPROD")" || ( -n "$PROD" && "$(host "$PROD")" == "$(host "$NONPROD")" ) ]]; then
  echo "Two of the three strings point to the same database. Check them and run again." >&2
  exit 1
fi

q() { psql "$1" -X -qAt -v ON_ERROR_STOP=1 -c "$2"; }

COUNT_SQL="SELECT table_name || ' ' || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name;"

compare() {
  local old prod nonprod bad=0
  old="$(q "$OLD" "$COUNT_SQL")"
  prod=""; nonprod=""
  [[ -n "$PROD" ]] && prod="$(q "$PROD" "$COUNT_SQL")"
  [[ -n "$NONPROD" ]] && nonprod="$(q "$NONPROD" "$COUNT_SQL")"
  printf '\n%-32s %10s %10s %10s\n' "table" "DentDB" "prod" "nonprod"
  while read -r table rows; do
    [[ -z "$table" ]] && continue
    p="$(printf '%s\n' "$prod" | awk -v t="$table" '$1==t{print $2}')"
    n="$(printf '%s\n' "$nonprod" | awk -v t="$table" '$1==t{print $2}')"
    mark=""
    if [[ ( -n "$PROD" && "$p" != "$rows" ) || ( -n "$NONPROD" && "$n" != "$rows" ) ]]; then mark="  <-- MISMATCH"; bad=1; fi
    printf '%-32s %10s %10s %10s%s\n' "$table" "$rows" "${p:--}" "${n:--}" "$mark"
  done <<< "$old"
  echo
  if [[ "$bad" -eq 0 ]]; then
    echo "All tables match."
  else
    echo "Some tables do not match. Do NOT switch the app yet." >&2
    return 1
  fi
}

if [[ "$mode" == "check" ]]; then
  compare
  exit $?
fi

targets=()
[[ -n "$PROD" ]] && targets+=(PROD)
[[ -n "$NONPROD" ]] && targets+=(NONPROD)
for target in "${targets[@]}"; do
  tables="$(q "${!target}" "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';")"
  if [[ "$tables" != "0" ]]; then
    echo "The $target database already has $tables table(s). It must be empty; nothing was copied." >&2
    exit 1
  fi
done

folder="$HOME/CashflowBackups"
mkdir -p "$folder"
chmod 700 "$folder"
file="$folder/cashflow-DentDB-$(date +%Y-%m-%d-%H%M).dump"
umask 077

echo "1/3 Dumping the current database (DentDB)..."
pg_dump -Fc --no-owner --no-privileges --schema=public "$OLD" -f "$file"
echo "    Saved: $file ($(( $(wc -c < "$file") / 1024 )) KB)"

# Every item of the dump except "CREATE SCHEMA public" (it already exists
# in a new Neon database).
list="$(mktemp)"
trap 'rm -f "$list"' EXIT
pg_restore -l "$file" | grep -vE '^[0-9]+; [0-9]+ [0-9]+ SCHEMA - public ' > "$list"

if [[ -n "$PROD" ]]; then
  echo "2/3 Restoring into fcm-production..."
  pg_restore --no-owner --no-privileges --single-transaction --exit-on-error -L "$list" -d "$PROD" "$file"
fi
if [[ -n "$NONPROD" ]]; then
  echo "2/3 Restoring into fcm-nonprod..."
  pg_restore --no-owner --no-privileges --single-transaction --exit-on-error -L "$list" -d "$NONPROD" "$file"
fi

echo "3/3 Comparing row counts..."
compare
