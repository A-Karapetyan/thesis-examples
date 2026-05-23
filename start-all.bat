@echo off
echo ============================================
echo   Microservice Transaction Patterns Demo
echo   Saga Pattern vs Two-Phase Commit
echo   Database: MySQL
echo ============================================
echo.

echo Checking MySQL connection...
mysql -u root -proot -e "SELECT 1" >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Cannot connect to MySQL!
    echo Make sure MySQL is running with:
    echo   User: root
    echo   Password: root
    echo   Port: 3306
    echo.
    echo Or set environment variables: DB_HOST, DB_PORT, DB_USER, DB_PASSWORD
    pause
    exit /b 1
)
echo [OK] MySQL connected
echo.

start "Saga Pattern - Port 3000" cmd /c "cd /d %~dp0saga-pattern && node server.js"
echo [OK] Saga Pattern Service starting on http://localhost:3000

start "2PC Pattern - Port 4000" cmd /c "cd /d %~dp0two-phase-commit && node server.js"
echo [OK] 2PC Pattern Service starting on http://localhost:4000

start "UI Dashboard - Port 8080" cmd /c "cd /d %~dp0ui && node server.js"
echo [OK] UI Dashboard starting on http://localhost:8080

echo.
echo All services starting. Opening browser in 3 seconds...
timeout /t 3 /nobreak >nul
start http://localhost:8080
