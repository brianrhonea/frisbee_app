#!/usr/bin/env bash
# Builds firebase/build/site, which Firebase Hosting serves: invite-link
# fallbacks (/join/…, /g/…, /p/…), .well-known/, and redirects to the
# website for its old pages (/about, /help, /terms, /privacy, /cookies,
# /guidelines, /delete-account). Nothing is compiled.
#
# The website itself is apps/web (Next.js on Vercel); the old Flutter web
# app that Hosting used to serve at / is gone. See ARCHITECTURE.md.
#
# Runs before every `firebase deploy --only hosting` (firebase.json
# predeploy). Run it by hand to preview:
#   bash firebase/scripts/build_site.sh
#   cd firebase && firebase emulators:start --only hosting
set -euo pipefail

firebase_dir="$(cd "$(dirname "$0")/.." && pwd)"
site="$firebase_dir/build/site"

rm -rf "$site"
mkdir -p "$site"
# The trailing /. copies dotfiles too (.well-known for app links).
cp -R "$firebase_dir/hosting/." "$site/"

# Pages that moved to the website, and the invite page's links, point at the one for this project
# (firebase deploy sets GCLOUD_PROJECT; by hand it is the dev site).
case "${GCLOUD_PROJECT:-frisbee-app-brianrhonea-dev}" in
  frisbee-app-brianrhonea) website="https://stall10.app" ;;
  *) website="https://dev.stall10.app" ;;
esac
for page in index join about help privacy terms cookies guidelines delete-account; do
  sed -i.bak "s|__SITE__|$website|g" "$site/$page.html"
  rm "$site/$page.html.bak"
done
echo "Built firebase/build/site"
