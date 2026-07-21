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
  echo.
  pause
  exit /b
)
echo   [OK] Administrator.

where node >nul 2>&1
if %errorlevel% neq 0 (
  echo   [X] Node.js not found. Install from https://nodejs.org then retry.
  pause
  exit /b
)
for /f "delims=" %%v in ('node -v') do echo   [OK] Node %%v
echo   [OK] Folder: %cd%
echo.

REM Resolve full path to node.exe
for /f "delims=" %%p in ('where node') do set "NODEPATH=%%p"

echo   Creating a hidden launcher...
> "%~dp0run-hidden.vbs" echo Set s = CreateObject("WScript.Shell")
>>"%~dp0run-hidden.vbs" echo s.CurrentDirectory = "%~dp0"
>>"%~dp0run-hidden.vbs" echo s.Run "cmd /c ""set PORT=4100 && """"%NODEPATH%"""" """"%~dp0server.js"""""" ", 0, False

echo   Registering the boot task (runs at startup, no window)...
schtasks /Create /TN "JD Marksheets" /TR "wscript.exe \"%~dp0run-hidden.vbs\"" /SC ONSTART /RU SYSTEM /RL HIGHEST /F
if %errorlevel% neq 0 (
  echo   [X] Could not create the task. See the message above.
  pause
  exit /b
)
echo   [OK] Auto-start task created.
echo.

echo   Starting it now so you do not have to reboot...
schtasks /Run /TN "JD Marksheets" >nul 2>&1
timeout /t 4 >nul

echo   Checking it is listening on port 4100...
netstat -ano | findstr :4100 >nul 2>&1
if %errorlevel% equ 0 (
  echo   [OK] Running. Open http://localhost:4100
) else (
  echo   [!] Not detected yet - it may take a few seconds. Try http://localhost:4100 in a moment.
)
echo.
echo   Done. From now on the server starts automatically when the laptop boots.
echo.
pause
