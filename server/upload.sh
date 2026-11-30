#!/bin/sh
set -e
cd "$(dirname "$0")"
SRC="${1:-../motions}"
for dir in "$SRC"/*/; do
  id=$(basename "$dir")
  for f in react.jsx js.html; do
    if [ -f "$dir$f" ]; then
      npx wrangler kv key put "$id/$f" --path "$dir$f" --binding CODE --remote
      echo "uploaded $id/$f"
    fi
  done
done
