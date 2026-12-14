#!/usr/bin/env bash
# Creates a SEPARATE test database so the test suite never touches real/dev data.
# Run once, from the repo root, with the env loaded:
#   set -a && . .env && set +a && bash scripts/setup-test-db.sh
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL first:  set -a && . .env && set +a}"

# Derive the test URL by swapping the database name.
TEST_URL="${DATABASE_URL/social_hub_lite?/social_hub_lite_test?}"
if [ "$TEST_URL" = "$DATABASE_URL" ]; then
  echo "Could not derive a test URL from DATABASE_URL (expected .../social_hub_lite?...)."
  exit 1
fi

echo "1/3 Creating database social_hub_lite_test (if missing)…"
docker exec -i shl-postgres psql "$DATABASE_URL" -c "CREATE DATABASE social_hub_lite_test" 2>/dev/null \
  || echo "    (already exists — ok)"

echo "2/3 Applying migrations to the test database…"
DATABASE_URL="$TEST_URL" pnpm --filter @shl/database exec prisma migrate deploy

echo "3/3 Seeding the test database (platform catalog)…"
DATABASE_URL="$TEST_URL" pnpm --filter @shl/database exec tsx prisma/seed.ts

echo
echo "Done. Add this line to your .env so tests use it automatically:"
echo "  TEST_DATABASE_URL=$TEST_URL"
echo
echo "(load-env.ts already switches to TEST_DATABASE_URL when NODE_ENV=test.)"
