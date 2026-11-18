@echo off
setlocal
cd /d "%~dp0"
node scripts/check.mjs --share
if errorlevel 1 pause
endlocal
