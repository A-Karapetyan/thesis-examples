@echo off
echo ============================================
echo   Microservice Transaction Patterns Demo
echo   Saga Pattern vs Two-Phase Commit
echo   Database: MySQL 8.4
echo ============================================
echo.

:: Start MySQL if not already running
echo Checking if MySQL is already running...
netstat -an | findstr "3306" | findstr "LISTENING" >nul 2>&1
if %errorlevel% neq 0 (
    echo [..] Starting MySQL server...
    start "" /B "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqld.exe" --datadir=C:\Users\ak015632\mysql-data --port=3306
    echo [..] Waiting for MySQL to be ready...
    timeout /t 5 /nobreak >nul
) else (
    echo [OK] MySQL is already running
)

:: Verify MySQL connection
"C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" -u root -proot -e "SELECT 1" >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Cannot connect to MySQL on port 3306!
    echo   Make sure MySQL credentials are: root / root
    pause
    exit /b 1
)
echo [OK] MySQL connected successfully
echo.

:: Start microservices
start "Saga Pattern - Port 3000" cmd /c "cd /d %~dp0saga-pattern && node server.js"
echo [OK] Saga Pattern Service starting on http://localhost:3000

start "2PC Pattern - Port 4000" cmd /c "cd /d %~dp0two-phase-commit && node server.js"
echo [OK] 2PC Pattern Service starting on http://localhost:4000

start "UI Dashboard - Port 8080" cmd /c "cd /d %~dp0ui && node server.js"
echo [OK] UI Dashboard starting on http://localhost:8080

echo.
echo ============================================
echo   All services starting!
echo   MySQL:  localhost:3306
echo   Saga:   http://localhost:3000
echo   2PC:    http://localhost:4000
echo   UI:     http://localhost:8080
echo ============================================
echo.
echo Opening browser in 3 seconds...
timeout /t 3 /nobreak >nul
start http://localhost:8080
