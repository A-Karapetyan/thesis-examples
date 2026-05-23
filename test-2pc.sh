#!/bin/bash
echo "============================================"
echo "  TWO-PHASE COMMIT - Bank Transfer Tests"
echo "============================================"
echo ""

echo "--- Test 1: Successful Transfer ($500 from ACC-001 to ACC-002) ---"
curl -s -X POST http://localhost:4000/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromAccount": "ACC-001", "toAccount": "ACC-002", "amount": 500}' | jq .
echo ""

echo "--- Test 2: Failed Transfer (Insufficient funds: $99999 from ACC-002) ---"
curl -s -X POST http://localhost:4000/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromAccount": "ACC-002", "toAccount": "ACC-003", "amount": 99999}' | jq .
echo ""

echo "--- Test 3: Failed Transfer (Exceeds limit: $60000) ---"
curl -s -X POST http://localhost:4000/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromAccount": "ACC-001", "toAccount": "ACC-002", "amount": 60000}' | jq .
echo ""

echo "--- Account Balances After Tests ---"
curl -s http://localhost:4001/accounts | jq .
echo ""

echo "--- All 2PC Transactions ---"
curl -s http://localhost:4000/transfers | jq .
echo ""

echo "--- Transaction Logs (Account Service) ---"
curl -s http://localhost:4001/transaction-log | jq .
echo ""

echo "--- Transaction Logs (Payment Service) ---"
curl -s http://localhost:4002/transaction-log | jq .
