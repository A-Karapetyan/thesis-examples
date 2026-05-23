Write-Host "Stopping all services..." -ForegroundColor Yellow
Get-Process -Name "node" -ErrorAction SilentlyContinue | Stop-Process -Force
Write-Host "[OK] Node.js services stopped" -ForegroundColor Green

Get-Process -Name "mysqld" -ErrorAction SilentlyContinue | Stop-Process -Force
Write-Host "[OK] MySQL stopped" -ForegroundColor Green

Write-Host "All services stopped." -ForegroundColor Cyan
