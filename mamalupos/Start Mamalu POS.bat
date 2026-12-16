@echo off
cd /d "%~dp0"

rem This file must stay inside the Mamalu POS folder (next to package.json).
rem To open the app from the Desktop, use a shortcut to this file instead of a copy.
if exist "%~dp0package.json" goto start
echo.
echo  ============================================================
echo   This "Start Mamalu POS" file is not in the Mamalu POS folder.
echo.
echo   Put it back in the Mamalu POS folder (the one with the
echo   server, public and data folders). Then right-click it and
echo   choose Send to, Desktop - create shortcut.
echo   Use that shortcut to open the app from the Desktop.
echo  ============================================================
echo.
pause
exit /b 1

:start
echo Starting Mamalu POS...
start "" http://localhost:3000
npm start
pause
