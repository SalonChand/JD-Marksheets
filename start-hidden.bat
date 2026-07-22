@echo off
cd /d "%~dp0"
if not exist "%~dp0_jdhidden.vbs" (
  echo Auto-start is not installed yet. Run install-service.bat as administrator first.
  pause & exit /b
)
wscript.exe "%~dp0_jdhidden.vbs"
echo JD Marksheets started in the background (no window).
timeout /t 2 >nul
