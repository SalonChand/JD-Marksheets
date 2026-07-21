@echo off
title Install JD Marksheets auto-start
cd /d "%~dp0"
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo.
  echo   This installer must run as Administrator.
  echo   Right-click install-service.bat and choose "Run as administrator".
  echo.
  pause
  exit /b
)
echo.
echo   Installing JD Marksheets so it starts automatically on boot...
echo.
if not exist "node_modules\node-windows" (
  echo   Downloading the service helper (one time, needs internet)...
  call npm install node-windows --no-save
)
node service-install.js
echo.
pause
