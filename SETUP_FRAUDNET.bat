@echo off
setlocal
cd /d "%~dp0"
if exist "runtime\python.exe" goto portable
where npm.cmd >nul 2>nul || (echo Install Node.js 22 or newer with npm, then retry. & exit /b 1)
call npm.cmd --prefix frontend ci --no-audit --no-fund
if errorlevel 1 exit /b 1
call npm.cmd --prefix frontend run build
if errorlevel 1 exit /b 1
echo Setup complete. Run START_FRAUDNET.bat to open the local workbench.
exit /b 0
:portable
"runtime\python.exe" -c "import sqlite3, ssl; from backend.models import load_artifact; load_artifact()"
if errorlevel 1 (echo Runtime or model check failed. Extract the full ZIP to a writable folder. & exit /b 1)
if not exist "frontend\dist\index.html" (echo The web client is missing. Extract the full ZIP again. & exit /b 1)
echo Offline setup verified. Run START_FRAUDNET.bat and open http://127.0.0.1:8000
