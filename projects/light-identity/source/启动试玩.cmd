@echo off
cd /d "%~dp0"
if not exist dist\index.html (
  echo Please run npm install and npm run build first.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:4173 in your browser. Keep this window open.
node scripts\server.mjs
pause
