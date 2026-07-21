@echo off
title Install JD Marksheets auto-start
cd /d "%~dp0"

echo ============================================
echo   JD Marksheets - install auto-start
echo ============================================
echo.
net session >nul 2>&1
if %errorlevel% neq 0 ( echo   [X] Run as administrator ^(right-click^). & pause & exit /b )
echo   [OK] Administrator.
where node >nul 2>&1
if %errorlevel% neq 0 ( echo   [X] Node.js not found - install from nodejs.org & pause & exit /b )
for /f "delims=" %%p in ('where node') do set "NODEPATH=%%p"
echo   [OK] node at %NODEPATH%
echo   [OK] Folder: %cd%
echo.

REM --- launcher: free port 4100 first, then start node with logging ---
> "%~dp0_jdstart.cmd" echo @echo off
>>"%~dp0_jdstart.cmd" echo cd /d "%~dp0"
>>"%~dp0_jdstart.cmd" echo set PORT=4100
>>"%~dp0_jdstart.cmd" echo for /f "tokens=5" %%%%p in ('netstat -ano ^^^| findstr :4100 ^^^| findstr LISTENING') do taskkill /PID %%%%p /F ^>nul 2^>^&1
>>"%~dp0_jdstart.cmd" echo "%NODEPATH%" "%~dp0server.js" ^> "%~dp0server-log.txt" 2^>^&1

echo   Freeing port 4100 if something is on it...
for /f "tokens=5" %%p in ('netstat -ano ^| findstr :4100 ^| findstr LISTENING') do taskkill /PID %%p /F >nul 2>&1
timeout /t 1 >nul

echo   Testing the launcher...
start "" /min "%~dp0_jdstart.cmd"
set /a t=0
:w
timeout /t 1 >nul
netstat -ano | findstr :4100 | findstr LISTENING >nul 2>&1
if %errorlevel% equ 0 goto ok
set /a t+=1
if %t% lss 8 goto w
echo   [X] Launcher did not open port 4100. Log:
echo   ---------------------------------------------
if exist "%~dp0server-log.txt" type "%~dp0server-log.txt"
echo   ---------------------------------------------
pause & exit /b
:ok
echo   [OK] Server is listening.
echo.
echo   Registering to run at logon...
schtasks /Delete /TN "JD Marksheets" /F >nul 2>&1
schtasks /Create /TN "JD Marksheets" /TR "\"%~dp0_jdstart.cmd\"" /SC ONLOGON /RL HIGHEST /F >nul
if %errorlevel% neq 0 ( echo   [X] Task creation failed. & pause & exit /b )
echo   [OK] Auto-start registered.
echo.
echo   Done. Open  http://localhost:4100
echo   It restarts itself at each login and will not clash with an
echo   already-running copy (it frees the port first).
echo.
pause
