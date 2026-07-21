@echo off
title Remove JD Marksheets auto-start
cd /d "%~dp0"
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo   Right-click uninstall-service.bat and choose "Run as administrator".
  pause
  exit /b
)
node service-uninstall.js
echo.
pause
