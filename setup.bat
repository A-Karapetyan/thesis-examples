@echo off
echo ============================================
echo   SETUP: Installing dependencies
echo ============================================
echo.

echo [1/3] Installing Saga Pattern dependencies...
cd /d %~dp0saga-pattern
call npm install
echo.

echo [2/3] Installing 2PC Pattern dependencies...
cd /d %~dp0two-phase-commit
call npm install
echo.

echo [3/3] Installing UI dependencies...
cd /d %~dp0ui
call npm install
echo.

echo ============================================
echo   DONE! All dependencies installed.
echo.
echo   Next steps:
echo   1. Make sure MySQL is running (root/root on port 3306)
echo   2. Run start-all.bat to launch the services
echo ============================================
pause
