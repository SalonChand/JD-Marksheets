@echo off
title Install JD Marksheets auto-start
cd /d "%~dp0"

echo ============================================
echo   JD Marksheets - install auto-start (hidden)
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

REM --- launcher batch: free the port, then run node (output to log) ---
> "%~dp0_jdstart.cmd" echo @echo off
>>"%~dp0_jdstart.cmd" echo cd /d "%~dp0"
>>"%~dp0_jdstart.cmd" echo set PORT=4100
>>"%~dp0_jdstart.cmd" echo for /f "tokens=5" %%%%p in ('netstat -ano ^^^| findstr :4100 ^^^| findstr LISTENING') do taskkill /PID %%%%p /F ^>nul 2^>^&1
>>"%~dp0_jdstart.cmd" echo "%NODEPATH%" "%~dp0server.js" ^> "%~dp0server-log.txt" 2^>^&1

REM --- VBS shim: runs the batch completely hidden (window style 0) ---
> "%~dp0_jdhidden.vbs" echo Dim sh, p
>>"%~dp0_jdhidden.vbs" echo Set sh = CreateObject("WScript.Shell")
>>"%~dp0_jdhidden.vbs" echo p = "%~dp0_jdstart.cmd"
>>"%~dp0_jdhidden.vbs" echo sh.Run Chr(34) ^& p ^& Chr(34), 0, False

echo   Stopping any copy that is already running...
schtasks /End /TN "JD Marksheets" >nul 2>&1
for /f "tokens=5" %%p in ('netstat -ano ^| findstr :4100 ^| findstr LISTENING') do taskkill /PID %%p /F >nul 2>&1
timeout /t 2 >nul

echo   Testing the hidden launcher...
wscript.exe "%~dp0_jdhidden.vbs"
set /a t=0
:w
timeout /t 1 >nul
netstat -ano | findstr :4100 | findstr LISTENING >nul 2>&1
if %errorlevel% equ 0 goto ok
set /a t+=1
if %t% lss 10 goto w
echo   [X] Hidden launcher did not open port 4100. Log:
echo   ---------------------------------------------
if exist "%~dp0server-log.txt" type "%~dp0server-log.txt"
echo   ---------------------------------------------
pause & exit /b
:ok
echo   [OK] Server is running with NO visible window.
echo.
echo   Registering it to start hidden at logon...
schtasks /Delete /TN "JD Marksheets" /F >nul 2>&1
schtasks /Create /TN "JD Marksheets" /TR "wscript.exe \"%~dp0_jdhidden.vbs\"" /SC ONLOGON /RL HIGHEST /F >nul
if %errorlevel% neq 0 ( echo   [X] Task creation failed. & pause & exit /b )
echo   [OK] Auto-start registered (hidden).
echo.
echo   Done. Open  http://localhost:4100
echo   No terminal window will appear from now on.
echo   To see server messages, open  server-log.txt  in this folder.
echo.
pause
