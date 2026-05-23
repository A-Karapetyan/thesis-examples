@echo off
echo Stopping all services...

taskkill /IM node.exe /F >nul 2>&1
echo [OK] Node.js services stopped

taskkill /IM mysqld.exe /F >nul 2>&1
echo [OK] MySQL stopped

echo.
echo All services stopped.
pause
