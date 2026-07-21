@echo off
title JD Marksheets - diagnose
cd /d "%~dp0"
echo === Where am I ===
echo %cd%
echo.
echo === Am I admin? ===
net session >nul 2>&1 && echo YES admin || echo NO - not admin
echo.
echo === Node installed? ===
where node 2>nul || echo node NOT found
node -v 2>nul
echo.
echo === Files present? ===
if exist server.js (echo server.js OK) else (echo server.js MISSING)
if exist service-install.js (echo service-install.js OK) else (echo service-install.js MISSING)
echo.
echo === Try starting the server directly for 5 seconds ===
echo (if this prints the startup banner, the app itself is fine)
start /b node server.js
timeout /t 5 >nul
echo.
echo === Is anything listening on 4100? ===
netstat -ano | findstr :4100
echo.
echo Copy everything above and send it back.
pause
