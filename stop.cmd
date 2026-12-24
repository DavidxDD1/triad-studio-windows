@echo off
setlocal
cd /d "%~dp0"
node "%~dp0scripts\launch.mjs" --stop
if errorlevel 1 pause
