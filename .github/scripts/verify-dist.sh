#!/usr/bin/env bash
set -euo pipefail

# Bind the checksum file to the immutable artifact name before using it.
digest=${1##*-}
[[ "$digest" =~ ^[0-9a-f]{64}$ ]]
printf '%s  dist.zip\n' "$digest" | cmp - SHA256SUMS
sha256sum -c SHA256SUMS
unzip -tq dist.zip
unzip -q dist.zip
test -s dist/index.html
version=$(node -p "require('./package.json').version")
grep -Fq -e "\`v$version\`" -e "\"v$version\"" -e "'v$version'" dist/assets/*.js
