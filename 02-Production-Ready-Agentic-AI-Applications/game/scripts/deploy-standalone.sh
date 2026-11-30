#!/usr/bin/env bash
# Ships the standalone game, the static site with no server (engineering spec, section 17).
#
#   scripts/deploy-standalone.sh            check, build and deploy to production
#   scripts/deploy-standalone.sh --preview  the same to a preview address, which production does not see
#   scripts/deploy-standalone.sh --skip-checks   build and deploy only (after a run that passed)
#
# The site is built on this Mac from the pack in CONTENT_DIR (by default `content/` here or
# `../content/`), and only the built files are uploaded. It needs the Vercel CLI signed in
# (`npx vercel whoami`) and this folder linked to the project (`npx vercel link`, once).
set -euo pipefail
cd "$(dirname "$0")/.."
VERCEL="npx -y vercel@68.0.0"
TARGET=production; CHECKS=1
while [ $# -gt 0 ]; do
  case "$1" in
    --preview) TARGET=preview; shift ;;
    --skip-checks) CHECKS=0; shift ;;
    *) echo "unknown option $1"; exit 2 ;;
  esac
done
[ -f .vercel/project.json ] || { echo "This folder is not linked to a Vercel project. Run: npx vercel link"; exit 1; }

if [ "$CHECKS" = 1 ]; then
  npm run check
fi
export BUILD_ID="$(date -u +%Y%m%d-%H%M%S)-$(git rev-parse --short HEAD 2>/dev/null || echo nogit)"
npm run standalone:build

# The output in the layout Vercel takes as it is: the static files, and the routes of vercel.json.
# It is staged in a folder of its own, outside the repository, so that the upload is the built
# site and nothing else: no source, and no commit whose author Vercel would have to know.
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/.vercel/output"
cp .vercel/project.json "$STAGE/.vercel/project.json"
cp -R packages/standalone/dist "$STAGE/.vercel/output/static"
node scripts/vercel-output-config.mjs > "$STAGE/.vercel/output/config.json"

if [ "$TARGET" = production ]; then
  (cd "$STAGE" && $VERCEL deploy --prebuilt --prod --yes)
else
  (cd "$STAGE" && $VERCEL deploy --prebuilt --yes)
fi
echo "deployed build $BUILD_ID ($TARGET)"
