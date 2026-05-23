Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  TWO-PHASE COMMIT - Bank Transfer Tests" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

Write-Host "--- Test 1: Successful Transfer ($500 from ACC-001 to ACC-002) ---" -ForegroundColor Green
$body = '{"fromAccount": "ACC-001", "toAccount": "ACC-002", "amount": 500}'
Invoke-RestMethod -Uri "http://localhost:4000/transfer" -Method POST -Body $body -ContentType "application/json" | ConvertTo-Json -Depth 10
Write-Host ""

Write-Host "--- Test 2: Failed Transfer (Insufficient funds) ---" -ForegroundColor Yellow
$body = '{"fromAccount": "ACC-002", "toAccount": "ACC-003", "amount": 99999}'
try {
    Invoke-RestMethod -Uri "http://localhost:4000/transfer" -Method POST -Body $body -ContentType "application/json" | ConvertTo-Json -Depth 10
} catch {
    $_.ErrorDetails.Message | ConvertFrom-Json | ConvertTo-Json -Depth 10
}
Write-Host ""

Write-Host "--- Test 3: Failed Transfer (Exceeds limit: $60000) ---" -ForegroundColor Yellow
$body = '{"fromAccount": "ACC-001", "toAccount": "ACC-002", "amount": 60000}'
try {
    Invoke-RestMethod -Uri "http://localhost:4000/transfer" -Method POST -Body $body -ContentType "application/json" | ConvertTo-Json -Depth 10
} catch {
    $_.ErrorDetails.Message | ConvertFrom-Json | ConvertTo-Json -Depth 10
}
Write-Host ""

Write-Host "--- Account Balances After Tests ---" -ForegroundColor Magenta
Invoke-RestMethod -Uri "http://localhost:4001/accounts" | ConvertTo-Json -Depth 5
Write-Host ""

Write-Host "--- All 2PC Transactions ---" -ForegroundColor Magenta
Invoke-RestMethod -Uri "http://localhost:4000/transfers" | ConvertTo-Json -Depth 10
Write-Host ""

Write-Host "--- Transaction Logs (Account Service) ---" -ForegroundColor Magenta
Invoke-RestMethod -Uri "http://localhost:4001/transaction-log" | ConvertTo-Json -Depth 5
Write-Host ""

Write-Host "--- Transaction Logs (Payment Service) ---" -ForegroundColor Magenta
Invoke-RestMethod -Uri "http://localhost:4002/transaction-log" | ConvertTo-Json -Depth 5
