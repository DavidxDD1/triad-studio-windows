@echo off
setlocal
cd /d "%~dp0"
set "PATH=%USERPROFILE%\.local\bin;%LOCALAPPDATA%\agy\bin;%APPDATA%\npm;%PATH%"
where node >nul 2>&1 || goto :error
if not exist node_modules\vite\package.json (
  call npm ci
  if errorlevel 1 goto :error
)
if not exist dist-server\index.js goto :build
if not exist dist\index.html goto :build
goto :launch
:build
call npm run build
if errorlevel 1 goto :error
:launch
node "%~dp0scripts\launch.mjs"
if errorlevel 1 goto :error
exit /b 0
:error
echo Triad Studio failed to start. Check Node.js 24, npm and the port above.
pause
exit /b 1
