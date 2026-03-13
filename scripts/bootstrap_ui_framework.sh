#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <target_project_dir>"
  exit 1
fi

TARGET_DIR="$1"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
KIT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

mkdir -p "$TARGET_DIR/templates/components" "$TARGET_DIR/templates/pages" "$TARGET_DIR/assets/fonts"

cp "$KIT_DIR/templates/base.html" "$TARGET_DIR/templates/base.html"
cp "$KIT_DIR/templates/components/cards.html" "$TARGET_DIR/templates/components/cards.html"
cp "$KIT_DIR/templates/pages/"*.html "$TARGET_DIR/templates/pages/"
cp "$KIT_DIR/assets/styles.css" "$TARGET_DIR/assets/styles.css"
cp "$KIT_DIR/assets/ui-framework.js" "$TARGET_DIR/assets/ui-framework.js"
cp "$KIT_DIR/assets/fonts/"*.ttf "$TARGET_DIR/assets/fonts/"

echo "nettovvx Admin UI Starter copied to: $TARGET_DIR"
echo "Next step: wire static/templates in your backend and implement API endpoints from README.md"
