#!/bin/sh
set -eu
cd "$(dirname "$0")"
npm ci
npm run doctor
npm run build
exec npm start
