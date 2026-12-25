#!/bin/sh
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Инсталирай Node.js от https://nodejs.org и пусни пак."; exit 1; }
node server.js
