@echo off
title Install JD Marksheets auto-start
cd /d "%~dp0"

echo ============================================
echo   JD Marksheets - install auto-start
echo ============================================
echo.

net session >nul 2>&1
if %errorlevel% neq 0 (
  echo   [X] Not running as Administrator.
  echo   Right-click install-service.bat and choose "Run as administrator".
  pause & exit /b
)
echo   [OK] Administrator.

where node >nul 2>&1
if %errorlevel% neq 0 (
  echo   [X] Node.js not found. Install from https://nodejs.org then retry.
  pause & exit /b
)
for /f "delims=" %%v in ('node -v') do echo   [OK] Node %%v
for /f "delims=" %%p in ('where node') do set "NODEPATH=%%p"
echo   [OK] node at %NODEPATH%
echo   [OK] Folder: %cd%
echo.

REM --- write a hidden launcher batch (no nested-quote issues) ---
> "%~dp0_jdstart.cmd" echo @echo off
>>"%~dp0_jdstart.cmd" echo cd /d "%~dp0"
>>"%~dp0_jdstart.cmd" echo set PORT=4100
>>"%~dp0_jdstart.cmd" echo "%NODEPATH%" "%~dp0server.js"

REM --- VBS that runs the batch with no window ---
> "%~dp0_jdhidden.vbs" echo Set s = CreateObject("WScript.Shell")
>>"%~dp0_jdhidden.vbs" echo s.Run """%~dp0_jdstart.cmd""", 0, False

echo   Removing any old task...
schtasks /Delete /TN "JD Marksheets" /F >nul 2>&1

echo   Creating auto-start task (runs at logon, hidden)...
schtasks /Create /TN "JD Marksheets" /TR "wscript.exe \"%~dp0_jdhidden.vbs\"" /SC ONLOGON /RL HIGHEST /F
if %errorlevel% neq 0 (
  echo   [X] Could not create the task. Message is above.
  pause & exit /b
)
echo   [OK] Task created.
echo.

echo   Starting it now...
schtasks /Run /TN "JD Marksheets" >nul 2>&1
echo   Waiting for the server to come up...
set /a tries=0
:waitloop
timeout /t 1 >nul
netstat -ano | findstr :4100 | findstr LISTENING >nul 2>&1
if %errorlevel% equ 0 goto up
set /a tries+=1
if %tries% lss 12 goto waitloop
echo   [!] Did not detect port 4100 after 12s.
echo       Run DIAGNOSE.bat and send me what it prints.
pause & exit /b
:up
echo   [OK] Server is listening on port 4100.
echo.
echo   Open http://localhost:4100  - it should load now.
echo   From now on it starts automatically after you log in.
echo.
pause
