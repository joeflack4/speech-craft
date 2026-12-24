# Starts the game from this checkout in its own window. Installs and rebuilds first, but only when needed.
#   -Shortcut   puts a "Speech Craft (latest code)" icon on the Desktop instead of starting the game
#   -Prepare    (used by the script itself) does the install and build in a visible window
param([switch]$Shortcut, [switch]$Prepare)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
$shell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$self = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
Set-Location -LiteralPath $root

function Show-Problem($text) {
  Add-Type -AssemblyName System.Windows.Forms
  [void][System.Windows.Forms.MessageBox]::Show($text, 'Speech Craft', 'OK', 'Error')
}

function Test-NeedsInstall {
  $installed = Join-Path $root 'node_modules\.package-lock.json'
  if (-not (Test-Path $installed) -or -not (Test-Path $electron)) { return $true }
  (Get-Item 'package-lock.json').LastWriteTime -gt (Get-Item $installed).LastWriteTime
}

function Test-NeedsBuild {
  $built = 'desktop\build\server.cjs', 'desktop\build\client\index.html'
  foreach ($file in $built) { if (-not (Test-Path $file)) { return $true } }
  # Copying keeps the time at which the client was built.
  $time = (Get-Item 'desktop\build\client\index.html').LastWriteTime
  $sources = Get-ChildItem packages -Directory | Get-ChildItem | Where-Object { $_.Name -notin 'dist', 'node_modules', 'test' }
  $newest = $sources | Get-ChildItem -Recurse -File | Sort-Object LastWriteTime | Select-Object -Last 1
  $newest.LastWriteTime -gt $time
}

function Invoke-Step($title, [scriptblock]$step) {
  Write-Host "`n$title" -ForegroundColor Cyan
  & $step
  if ($LASTEXITCODE -ne 0) { throw "$title failed (code $LASTEXITCODE)." }
}

if ($Shortcut) {
  $path = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Speech Craft (latest code).lnk'
  $link = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
  $link.TargetPath = $shell
  $link.Arguments = "-WindowStyle Hidden $self"
  $link.WorkingDirectory = $root
  $link.WindowStyle = 7
  $link.Description = 'Speech Craft, built from the source folder'
  $icon = Join-Path $root 'desktop\icon.ico'
  if (Test-Path $icon) { $link.IconLocation = $icon } elseif (Test-Path $electron) { $link.IconLocation = $electron }
  $link.Save()
  Write-Host "Made $path"
  return
}

if ($Prepare) {
  $Host.UI.RawUI.WindowTitle = 'Speech Craft: getting ready'
  try {
    if (Test-NeedsInstall) {
      Invoke-Step 'Installing (a few minutes the first time)' { npm.cmd install }
      if (-not (Test-Path $electron)) { Invoke-Step 'Fetching the app window' { node node_modules\electron\install.js } }
      (Get-Item 'node_modules\.package-lock.json').LastWriteTime = Get-Date # npm leaves it alone when nothing changed
    }
    Invoke-Step 'Building' { npm.cmd run build }
    Invoke-Step 'Packing' { npm.cmd run prepare-build -w speech-craft-desktop }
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
  if ((Test-NeedsInstall) -or (Test-NeedsBuild)) {
    $work = Start-Process $shell -ArgumentList "$self -Prepare" -Wait -PassThru
    if ($work.ExitCode -ne 0) { exit 1 }
  }
  $keys = Join-Path $root '.env'
  if (-not $env:SPEECH_CRAFT_ENV_FILE -and (Test-Path $keys)) { $env:SPEECH_CRAFT_ENV_FILE = $keys }
  # The game server runs inside the app, so closing the window stops everything.
  Start-Process $electron -ArgumentList "`"$(Join-Path $root 'desktop')`"" -WorkingDirectory $root
} catch {
  Show-Problem "Speech Craft could not start.`n`n$_"
  exit 1
}
