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

REM Launcher: start node minimized-hidden via start /b, cwd fixed
> "%~dp0_jdstart.cmd" echo @echo off
>>"%~dp0_jdstart.cmd" echo cd /d "%~dp0"
>>"%~dp0_jdstart.cmd" echo set PORT=4100
>>"%~dp0_jdstart.cmd" echo "%NODEPATH%" "%~dp0server.js" ^> "%~dp0server-log.txt" 2^>^&1

echo   Testing the launcher directly (5s)...
start "" /min "%~dp0_jdstart.cmd"
set /a t=0
:w
timeout /t 1 >nul
netstat -ano | findstr :4100 | findstr LISTENING >nul 2>&1
if %errorlevel% equ 0 goto ok
set /a t+=1
if %t% lss 8 goto w
echo   [X] The launcher did not open port 4100.
echo       Opening the log so we can see why:
echo   ---------------------------------------------
if exist "%~dp0server-log.txt" type "%~dp0server-log.txt"
echo   ---------------------------------------------
echo   Send me the lines above.
pause & exit /b
:ok
echo   [OK] Launcher works - server is listening.
echo.
echo   Registering it to run at logon...
schtasks /Delete /TN "JD Marksheets" /F >nul 2>&1
schtasks /Create /TN "JD Marksheets" /TR "\"%~dp0_jdstart.cmd\"" /SC ONLOGON /RL HIGHEST /F >nul
if %errorlevel% neq 0 ( echo   [X] Task creation failed. & pause & exit /b )
echo   [OK] Auto-start registered.
echo.
echo   All set. Open  http://localhost:4100
echo   It will start automatically after you log in.
echo   (A small console window may appear at login - you can minimize it.)
echo.
pause
