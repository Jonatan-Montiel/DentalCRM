#!/bin/sh
# Lo ejecuta Cloudflare Pages en cada publicación: junta en sitio/ solo lo que debe ser público.
set -e
cd "$(dirname "$0")/.."
rm -rf sitio && mkdir sitio
cp -r index.html manifest.webmanifest sw.js css js icons dl sitio/
cp cloudflare/_headers cloudflare/404.html sitio/
