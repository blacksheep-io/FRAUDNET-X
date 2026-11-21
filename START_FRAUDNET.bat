@echo off
setlocal
cd /d "%~dp0"
if not exist "frontend\dist\index.html" (echo Run SETUP_FRAUDNET.bat first. & exit /b 1)
if defined FRAUDNET_PYTHON goto custom
where py.exe >nul 2>nul
if not errorlevel 1 goto launcher
python -c "import sys; sys.exit(sys.version_info < (3,10))" >nul 2>nul
if not errorlevel 1 goto python
set "FRAUDNET_PYTHON=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
if exist "%FRAUDNET_PYTHON%" goto custom
echo Install Python 3.10+ or set FRAUDNET_PYTHON to a Python executable.
exit /b 1
:custom
"%FRAUDNET_PYTHON%" -m backend.server %*
exit /b %errorlevel%
:launcher
py -3 -m backend.server %*
exit /b %errorlevel%
:python
python -m backend.server %*
exit /b %errorlevel%
