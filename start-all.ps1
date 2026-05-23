Write-Host "Starting all services..." -ForegroundColor Cyan
Write-Host ""

Start-Process -FilePath "node" -ArgumentList "server.js" -WorkingDirectory "$PSScriptRoot\saga-pattern" -WindowStyle Normal
Write-Host "[OK] Saga Pattern Service started on http://localhost:3000" -ForegroundColor Green

Start-Process -FilePath "node" -ArgumentList "server.js" -WorkingDirectory "$PSScriptRoot\two-phase-commit" -WindowStyle Normal
Write-Host "[OK] 2PC Pattern Service started on http://localhost:4000" -ForegroundColor Green

Start-Process -FilePath "node" -ArgumentList "server.js" -WorkingDirectory "$PSScriptRoot\ui" -WindowStyle Normal
Write-Host "[OK] UI Dashboard started on http://localhost:8080" -ForegroundColor Green

Write-Host ""
Write-Host "All services running! Opening browser..." -ForegroundColor Cyan
Start-Sleep -Seconds 2
Start-Process "http://localhost:8080"
