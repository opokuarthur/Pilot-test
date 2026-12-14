@echo off
cd /d "%~dp0"
echo Starting Mamalu POS...
start "" http://localhost:3000
npm start
pause
