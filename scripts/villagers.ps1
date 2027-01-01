# Opens the villager test room (docs/villager-room.md) from this checkout, with no terminal left in view.
#   -Shortcut   puts a "Speech Craft villagers (test)" icon on the Desktop instead
#   -Prepare    (used by the script itself) does the install in a visible window
param([switch]$Shortcut, [switch]$Prepare)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
$shell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$self = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
$name = 'Speech Craft villagers (test)'
Set-Location -LiteralPath $root

function Show-Problem($text) {
  Add-Type -AssemblyName System.Windows.Forms
  [void][System.Windows.Forms.MessageBox]::Show($text, $name, 'OK', 'Error')
}

function Test-NeedsInstall {
  $installed = Join-Path $root 'node_modules\.package-lock.json'
  if (-not (Test-Path $installed) -or -not (Test-Path $electron)) { return $true }
  (Get-Item 'package-lock.json').LastWriteTime -gt (Get-Item $installed).LastWriteTime
}

if ($Shortcut) {
  $path = Join-Path ([Environment]::GetFolderPath('Desktop')) "$name.lnk"
  $link = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
  $link.TargetPath = $shell
  $link.Arguments = "-WindowStyle Hidden $self"
  $link.WorkingDirectory = $root
  $link.WindowStyle = 7
  $link.Description = 'The villager test room of Speech Craft'
  $icon = Join-Path $root 'desktop\icon.ico'
  if (Test-Path $icon) { $link.IconLocation = $icon }
  $link.Save()
  Write-Host "Made $path"
  return
}

if ($Prepare) {
  $Host.UI.RawUI.WindowTitle = "$name`: getting ready"
  try {
    Write-Host 'Installing (a few minutes the first time)' -ForegroundColor Cyan
    npm.cmd install
    if ($LASTEXITCODE -ne 0) { throw 'Installing failed.' }
    if (-not (Test-Path $electron)) {
      node node_modules\electron\install.js
      if ($LASTEXITCODE -ne 0) { throw 'Fetching the app window failed.' }
    }
    (Get-Item 'node_modules\.package-lock.json').LastWriteTime = Get-Date
    exit 0
  } catch {
    Write-Host "`n$_" -ForegroundColor Red
    Read-Host 'Press Enter to close'
    exit 1
  }
}

try {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Show-Problem 'Node.js 22 or newer is needed. Get it from https://nodejs.org and try again.'
    exit 1
  }
  if (Test-NeedsInstall) {
    $work = Start-Process $shell -ArgumentList "$self -Prepare" -Wait -PassThru
    if ($work.ExitCode -ne 0) { exit 1 }
  }
  $own = Join-Path $root '.villager-room'
  New-Item -ItemType Directory -Force $own | Out-Null
  $log = Join-Path $own 'villagers.log'
  # Waits until the window is closed, which is when the script has stopped everything it started.
  $run = Start-Process (Get-Command node).Source -ArgumentList 'scripts\villagers.mjs' -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput $log -RedirectStandardError "$log.errors"
  $null = $run.Handle
  $run.WaitForExit()
  if ($run.ExitCode -eq 3) { Show-Problem 'The villager room is open already.' }
  elseif ($run.ExitCode -ne 0) { Show-Problem "The villager room stopped with a problem. See $log.errors" }
} catch {
  Show-Problem "The villager room could not start.`n`n$_"
  exit 1
}
