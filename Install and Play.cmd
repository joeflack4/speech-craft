@echo off
rem Double-click me: installs what is needed, puts an icon on the Desktop and starts the game.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\play.ps1" -Shortcut
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\play.ps1"
