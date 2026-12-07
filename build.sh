#!/bin/sh
# Construit les 3 versions à partir du même code (dossier app/)
set -e
cd "$(dirname "$0")"
rm -rf dist && mkdir -p dist/web
cp app/index.html app/app.css node_modules/hls.js/dist/hls.min.js dist/web/
# Rend le JavaScript compatible avec les TV LG webOS 5+ (Chromium 68) et Android TV 7+
npx esbuild app/app.js --target=chrome68 --minify --outfile=dist/web/app.js
# LG webOS
mkdir -p dist/webos-app && cp -r dist/web/* dist/webos-app/ && cp webos/appinfo.json dist/webos-app/
cp assets/icon.png assets/largeIcon.png dist/webos-app/
npx ares-package dist/webos-app -o dist
# Android TV : copie le code web dans le projet Android
rm -rf android/app/src/main/assets/www && mkdir -p android/app/src/main/assets/www
cp -r dist/web/* android/app/src/main/assets/www/
echo "OK : dist/web, dist/*.ipk, android/ prêt"
