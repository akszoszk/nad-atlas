@echo off
setlocal
echo Starting local server for NAD_AccStack at http://localhost:8088 ...
echo Press Ctrl+C to stop.

set "URL=http://localhost:8088/"
set "CHROME="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"

if defined CHROME (
    start "" "%CHROME%" "%URL%"
) else (
    start "" chrome "%URL%"
)

where node >nul 2>&1
if %errorlevel%==0 (
    node "%~dp0scripts\serve_local.js" 8088
) else (
    python -m http.server 8088 --directory "%~dp0web"
)
endlocal
