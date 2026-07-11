@echo off
title John Dewey Marksheets Server
cd /d "%~dp0"

echo ============================================
echo   John Dewey Marksheets
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed.
  echo Please install Node.js version 22 or newer from https://nodejs.org
  echo then run this file again.
  echo.
  pause
  exit /b
)

if not exist "node_modules" (
  echo First run: installing components, please wait...
  call npm install
  echo.
)
if not exist "node_modules\qrcode-terminal" (
  echo Adding QR code support...
  call npm install
  echo.
)

echo Allowing other devices through the Windows Firewall...
netsh advfirewall firewall show rule name="JD Marksheets" >nul 2>nul
if errorlevel 1 (
  netsh advfirewall firewall add rule name="JD Marksheets" dir=in action=allow protocol=TCP localport=4100 >nul 2>nul
)

echo Starting the server. Keep this window open while teachers use the app.
echo.
node server.js

echo.
echo Server stopped. Press any key to close.
pause >nul
