#!/usr/bin/env pwsh
# Windows install: copy the plugin and agent template into ~/.config/opencode
# and register the plugin in opencode.jsonc. Never copies any secrets.

param(
  [string]$Destination = "$env:USERPROFILE\.config\opencode"
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$pluginsDir = Join-Path $Destination "plugins"
$pluginTarget = Join-Path $pluginsDir "opencode-agy-node"
$agentsDir = Join-Path $Destination "agents"

New-Item -ItemType Directory -Force -Path $pluginTarget, $agentsDir | Out-Null

Copy-Item (Join-Path $repo "index.mjs"), (Join-Path $repo "bun-polyfill.mjs"), (Join-Path $repo "package.json") $pluginTarget -Force
Copy-Item (Join-Path $repo "agents\agy.md") (Join-Path $agentsDir "agy.md") -Force

Push-Location $pluginTarget
npm install --omit=dev --silent
Pop-Location

$cfg = Join-Path $Destination "opencode.jsonc"
if (Test-Path $cfg) {
  $raw = Get-Content $cfg -Raw
  if ($raw -notmatch 'opencode-agy-node') {
    Write-Host ""
    Write-Host "Now add this entry to the plugins array in $cfg :"
    Write-Host ('  "file:///' + ($pluginTarget -replace '\\','/' -replace '^/','') + '/",')
    Write-Host ""
    Write-Host "(Not editing your opencode.jsonc automatically — it may contain secrets.)"
  }
} else {
  Write-Host "No opencode.jsonc found. See examples/opencode.jsonc.example."
}

Write-Host "Done. Run 'agy login' if you have not authenticated agy yet."
