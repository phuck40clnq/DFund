@echo off
setlocal
cd /d "%~dp0"
node scripts/share.mjs
if errorlevel 1 pause
endlocal
