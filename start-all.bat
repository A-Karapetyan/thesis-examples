@echo off
echo ============================================
echo   Microservice Transaction Patterns Demo
echo   Saga Pattern vs Two-Phase Commit
echo   Database: MySQL 8.4
echo ============================================
echo.

:: Start MySQL if not already running
netstat -an | findstr "3306" | findstr "LISTENING" >nul 2>&1
if %errorlevel% neq 0 (
    echo [..] Starting MySQL server...
    start "" /B "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqld.exe" --datadir=C:\Users\ak015632\mysql-data --port=3306
    timeout /t 5 /nobreak >nul
    echo [OK] MySQL started
) else (
    echo [OK] MySQL already running
)
echo.

:: Kill any leftover node processes on our ports
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":3000 " ^| findstr "LISTENING"') do taskkill /PID %%a /F >nul 2>&1
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":4000 " ^| findstr "LISTENING"') do taskkill /PID %%a /F >nul 2>&1
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":8080 " ^| findstr "LISTENING"') do taskkill /PID %%a /F >nul 2>&1
timeout /t 1 /nobreak >nul

:: Start all services
start "Saga Pattern - Port 3000" cmd /k "cd /d %~dp0saga-pattern && node server.js"
start "2PC Pattern - Port 4000" cmd /k "cd /d %~dp0two-phase-commit && node server.js"
start "UI Dashboard - Port 8080" cmd /k "cd /d %~dp0ui && node server.js"

echo [OK] Saga Pattern Service  - http://localhost:3000
echo [OK] 2PC Pattern Service   - http://localhost:4000
echo [OK] UI Dashboard          - http://localhost:8080
echo.
echo Opening browser...
timeout /t 3 /nobreak >nul
start http://localhost:8080
