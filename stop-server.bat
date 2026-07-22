@echo off
title Stop JD Marksheets
cd /d "%~dp0"
echo Stopping JD Marksheets...
schtasks /End /TN "JD Marksheets" >nul 2>&1
set found=0
for /f "tokens=5" %%p in ('netstat -ano ^| findstr :4100 ^| findstr LISTENING') do (
  taskkill /PID %%p /F >nul 2>&1
  set found=1
)
echo Stopped. It will start again at the next login,
echo or run start-hidden.bat to start it now.
echo.
pause
