@echo off
title Remove JD Marksheets auto-start
cd /d "%~dp0"
net session >nul 2>&1
if %errorlevel% neq 0 ( echo Right-click and "Run as administrator". & pause & exit /b )
schtasks /End /TN "JD Marksheets" >nul 2>&1
schtasks /Delete /TN "JD Marksheets" /F
for /f "tokens=5" %%p in ('netstat -ano ^| findstr :4100 ^| findstr LISTENING') do taskkill /PID %%p /F >nul 2>&1
del "%~dp0_jdstart.cmd" "%~dp0_jdhidden.vbs" "%~dp0server-log.txt" >nul 2>&1
echo Done. Auto-start removed.
pause
