#!/usr/bin/env bash
# macOS / Linux install: copy the plugin and agent template into
# ~/.config/opencode and tell you which line to add to opencode.jsonc.
# Never copies any secrets.
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
dest="${1:-$HOME/.config/opencode}"
plugin_target="$dest/plugins/opencode-agy-node"

mkdir -p "$plugin_target" "$dest/agents"
cp "$repo/index.mjs" "$repo/bun-polyfill.mjs" "$repo/package.json" "$plugin_target/"
cp "$repo/agents/agy.md" "$dest/agents/agy.md"

( cd "$plugin_target" && npm install --omit=dev --silent )

echo
echo "Now add this entry to the plugins array in $dest/opencode.jsonc :"
echo "  \"file://$plugin_target/\","
echo
echo "(Not editing your opencode.jsonc automatically — it may contain secrets.)"
echo "Done. Run 'agy login' if you have not authenticated agy yet."
