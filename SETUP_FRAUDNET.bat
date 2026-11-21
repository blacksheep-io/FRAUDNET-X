@echo off
setlocal
cd /d "%~dp0"
where npm.cmd >nul 2>nul || (echo Install Node.js 22 or newer with npm, then retry. & exit /b 1)
call npm.cmd --prefix frontend ci --no-audit --no-fund
if errorlevel 1 exit /b 1
call npm.cmd --prefix frontend run build
if errorlevel 1 exit /b 1
echo Setup complete. Run START_FRAUDNET.bat to open the local workbench.
