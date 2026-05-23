Write-Host "Stopping all services..." -ForegroundColor Yellow
Get-Process -Name "node" -ErrorAction SilentlyContinue | Stop-Process -Force
Write-Host "[OK] All Node.js processes stopped." -ForegroundColor Green
