@echo off
title JD Marksheets - diagnose autostart
cd /d "%~dp0"
echo ================= DIAGNOSE =================
echo Folder: %cd%
echo.
echo --- Does the task exist? ---
schtasks /Query /TN "JD Marksheets" /V /FO LIST 2>&1 | findstr /I "TaskName Status Run Result Last Next"
echo.
echo --- Is anything on port 4100 right now? ---
netstat -ano | findstr :4100
echo.
echo --- Does the hidden launcher file exist? ---
if exist "%~dp0run-hidden.vbs" (echo run-hidden.vbs OK & type "%~dp0run-hidden.vbs") else (echo run-hidden.vbs MISSING)
echo.
echo --- Try running the server in THIS window (real errors show here) ---
echo (Ctrl+C to stop after you read it)
set PORT=4100
node "%~dp0server.js"
pause
