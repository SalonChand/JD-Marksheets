@echo off
title Install JD Marksheets auto-start
cd /d "%~dp0"

echo ============================================
echo   JD Marksheets - install auto-start
echo ============================================
echo.

REM --- check admin ---
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo   [X] Not running as Administrator.
  echo.
  echo   Close this, then RIGHT-CLICK install-service.bat
  echo   and choose "Run as administrator".
  echo.
  pause
  exit /b
)
echo   [OK] Running as Administrator.

REM --- check node exists ---
where node >nul 2>&1
if %errorlevel% neq 0 (
  echo   [X] Node.js was not found on this computer.
  echo.
  echo   Install Node.js from https://nodejs.org  then run this again.
  echo.
  pause
  exit /b
)
for /f "delims=" %%v in ('node -v') do echo   [OK] Node.js %%v found.
echo   [OK] Folder: %cd%
echo.

REM --- get node-windows if missing ---
if not exist "node_modules\node-windows" (
  echo   Downloading service helper node-windows (needs internet, one time)...
  call npm install node-windows --no-save
  if not exist "node_modules\node-windows" (
    echo.
    echo   [X] Could not download node-windows.
    echo   Check the internet connection and try again.
    echo.
    pause
    exit /b
  )
  echo   [OK] Helper installed.
) else (
  echo   [OK] Helper already present.
)
echo.

echo   Registering the Windows service...
node service-install.js
echo.
echo   If you saw "running in the background" above, it worked.
echo   Test it now: open http://localhost:4100 in a browser.
echo.
pause
