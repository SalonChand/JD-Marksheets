@echo off
title Remove JD Marksheets auto-start
cd /d "%~dp0"
net session >nul 2>&1
if %errorlevel% neq 0 ( echo Right-click and "Run as administrator". & pause & exit /b )
echo Stopping and removing the auto-start task...
schtasks /End /TN "JD Marksheets" >nul 2>&1
schtasks /Delete /TN "JD Marksheets" /F
REM stop any running server on 4100
for /f "tokens=5" %%p in ('netstat -ano ^| findstr :4100 ^| findstr LISTENING') do taskkill /PID %%p /F >nul 2>&1
if exist "%~dp0run-hidden.vbs" del "%~dp0run-hidden.vbs"
echo Done. Auto-start removed.
echo.
pause
