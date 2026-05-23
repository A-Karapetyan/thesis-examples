#!/bin/bash
echo "============================================"
echo "  SAGA PATTERN - Bank Transfer Tests"
echo "============================================"
echo ""

echo "--- Test 1: Successful Transfer ($500 from ACC-001 to ACC-002) ---"
curl -s -X POST http://localhost:3000/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromAccount": "ACC-001", "toAccount": "ACC-002", "amount": 500}' | jq .
echo ""
sleep 3

echo "--- Test 2: Failed Transfer (Insufficient funds: $99999 from ACC-002) ---"
curl -s -X POST http://localhost:3000/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromAccount": "ACC-002", "toAccount": "ACC-003", "amount": 99999}' | jq .
echo ""
sleep 3

echo "--- Test 3: Failed Transfer (Exceeds limit: $60000) ---"
curl -s -X POST http://localhost:3000/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromAccount": "ACC-001", "toAccount": "ACC-002", "amount": 60000}' | jq .
echo ""
sleep 3

echo "--- Account Balances After Tests ---"
curl -s http://localhost:3001/accounts | jq .
echo ""

echo "--- All Saga Transfers ---"
curl -s http://localhost:3000/transfers | jq .
echo ""

echo "--- Notifications Sent ---"
curl -s http://localhost:3003/notifications | jq .
