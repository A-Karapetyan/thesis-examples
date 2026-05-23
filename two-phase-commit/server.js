const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { initDatabase } = require('./db');

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

let db; // { accountPool, paymentPool, coordinatorPool }
let transferAttemptCount = 0;

// ============================================================
// PARTICIPANT: Account Service (uses tpc_account_service DB)
// ============================================================

function accountPrepare(transactionId, accountNumber, operation, amount) {
  return new Promise((resolve) => {
    setTimeout(async () => {
      const [rows] = await db.accountPool.query('SELECT * FROM accounts WHERE account_number = ?', [accountNumber]);

      if (rows.length === 0) {
        resolve({ vote: 'NO', participant: `account-${operation.toLowerCase()}`, reason: `Account ${accountNumber} not found` });
        return;
      }

      const account = rows[0];

      // Simulate failure on every 3rd attempt (CREDIT side)
      if (operation === 'CREDIT' && transferAttemptCount % 3 === 0) {
        console.log(`    [Account] PREPARE ${operation} ${accountNumber}: !! SIMULATED FAILURE`);
        await db.accountPool.query('INSERT INTO transaction_log (transaction_id, account_number, operation, amount, phase, status, reason) VALUES (?,?,?,?,?,?,?)',
          [transactionId, accountNumber, operation, amount, 'PREPARE', 'VOTED_NO', 'simulated failure']);
        resolve({ vote: 'NO', participant: `account-${operation.toLowerCase()}`, reason: 'Credit service temporarily unavailable (simulated failure every 3rd attempt)' });
        return;
      }

      if (account.locked && account.lock_transaction_id !== transactionId) {
        resolve({ vote: 'NO', participant: `account-${operation.toLowerCase()}`, reason: `Account ${accountNumber} is locked by another transaction` });
        return;
      }

      if (operation === 'DEBIT' && parseFloat(account.balance) < amount) {
        await db.accountPool.query('INSERT INTO transaction_log (transaction_id, account_number, operation, amount, phase, status, reason) VALUES (?,?,?,?,?,?,?)',
          [transactionId, accountNumber, operation, amount, 'PREPARE', 'VOTED_NO', 'insufficient balance']);
        resolve({ vote: 'NO', participant: `account-${operation.toLowerCase()}`, reason: `Insufficient balance: ${account.balance} < ${amount}` });
        return;
      }

      // LOCK the resource
      await db.accountPool.query('UPDATE accounts SET locked = TRUE, lock_transaction_id = ? WHERE account_number = ?', [transactionId, accountNumber]);
      await db.accountPool.query('INSERT INTO transaction_log (transaction_id, account_number, operation, amount, phase, status) VALUES (?,?,?,?,?,?)',
        [transactionId, accountNumber, operation, amount, 'PREPARE', 'VOTED_YES']);

      console.log(`    [Account] PREPARE ${operation} ${accountNumber}: LOCKED resource, VOTE YES`);
      resolve({ vote: 'YES', participant: `account-${operation.toLowerCase()}` });
    }, 50 + Math.random() * 100);
  });
}

function accountCommit(transactionId, accountNumber, operation, amount) {
  return new Promise((resolve) => {
    setTimeout(async () => {
      if (operation === 'DEBIT') {
        await db.accountPool.query('UPDATE accounts SET balance = balance - ?, locked = FALSE, lock_transaction_id = NULL WHERE account_number = ?', [amount, accountNumber]);
      } else {
        await db.accountPool.query('UPDATE accounts SET balance = balance + ?, locked = FALSE, lock_transaction_id = NULL WHERE account_number = ?', [amount, accountNumber]);
      }

      await db.accountPool.query('INSERT INTO transaction_log (transaction_id, account_number, operation, amount, phase, status) VALUES (?,?,?,?,?,?)',
        [transactionId, accountNumber, operation, amount, 'COMMIT', 'COMMITTED']);

      console.log(`    [Account] COMMIT ${operation} ${accountNumber}: Applied and UNLOCKED`);
      resolve({ status: 'COMMITTED', participant: `account-${operation.toLowerCase()}` });
    }, 20 + Math.random() * 50);
  });
}

function accountAbort(transactionId, accountNumber, operation, amount) {
  return new Promise((resolve) => {
    setTimeout(async () => {
      await db.accountPool.query('UPDATE accounts SET locked = FALSE, lock_transaction_id = NULL WHERE account_number = ? AND lock_transaction_id = ?', [accountNumber, transactionId]);
      await db.accountPool.query('INSERT INTO transaction_log (transaction_id, account_number, operation, amount, phase, status) VALUES (?,?,?,?,?,?)',
        [transactionId, accountNumber, operation, amount, 'ABORT', 'ABORTED']);

      console.log(`    [Account] ABORT ${operation} ${accountNumber}: UNLOCKED resource`);
      resolve({ status: 'ABORTED', participant: `account-${operation.toLowerCase()}` });
    }, 20);
  });
}

// ============================================================
// PARTICIPANT: Payment Service (uses tpc_payment_service DB)
// ============================================================

function paymentPrepare(transactionId, fromAccount, toAccount, amount) {
  return new Promise((resolve) => {
    setTimeout(async () => {
      if (amount > 50000) {
        await db.paymentPool.query('INSERT INTO transaction_log (transaction_id, phase, status, details) VALUES (?,?,?,?)', [transactionId, 'PREPARE', 'VOTED_NO', 'exceeds limit']);
        resolve({ vote: 'NO', participant: 'payment', reason: 'Payment amount exceeds maximum limit of 50,000' }); return;
      }
      if (amount <= 0) { resolve({ vote: 'NO', participant: 'payment', reason: 'Payment amount must be positive' }); return; }
      if (fromAccount === toAccount) { resolve({ vote: 'NO', participant: 'payment', reason: 'Cannot transfer to the same account' }); return; }

      await db.paymentPool.query('INSERT INTO transaction_log (transaction_id, phase, status, details) VALUES (?,?,?,?)',
        [transactionId, 'PREPARE', 'VOTED_YES', JSON.stringify({ fromAccount, toAccount, amount })]);

      console.log(`    [Payment] PREPARE: Validated payment rules, VOTE YES`);
      resolve({ vote: 'YES', participant: 'payment' });
    }, 50 + Math.random() * 100);
  });
}

function paymentCommit(transactionId, fromAccount, toAccount, amount) {
  return new Promise((resolve) => {
    setTimeout(async () => {
      await db.paymentPool.query('INSERT INTO payments (transaction_id, from_account, to_account, amount, status) VALUES (?,?,?,?,?)',
        [transactionId, fromAccount, toAccount, amount, 'completed']);
      await db.paymentPool.query('INSERT INTO transaction_log (transaction_id, phase, status) VALUES (?,?,?)', [transactionId, 'COMMIT', 'COMMITTED']);

      console.log(`    [Payment] COMMIT: Payment recorded`);
      resolve({ status: 'COMMITTED', participant: 'payment' });
    }, 20);
  });
}

function paymentAbort(transactionId) {
  return new Promise((resolve) => {
    setTimeout(async () => {
      await db.paymentPool.query('INSERT INTO transaction_log (transaction_id, phase, status) VALUES (?,?,?)', [transactionId, 'ABORT', 'ABORTED']);
      console.log(`    [Payment] ABORT: Payment discarded`);
      resolve({ status: 'ABORTED', participant: 'payment' });
    }, 20);
  });
}

// ============================================================
// 2PC COORDINATOR
// ============================================================
async function executeTransfer(transactionId, fromAccount, toAccount, amount) {
  const startTime = Date.now();

  console.log(`\n[2PC Coordinator] ===== TRANSACTION STARTED =====`);
  console.log(`  ID: ${transactionId}`);
  console.log(`  Transfer: ${amount} USD from ${fromAccount} to ${toAccount}\n`);

  // PHASE 1: PREPARE
  console.log(`  [Phase 1: PREPARE] Resources will be LOCKED...\n`);
  await db.coordinatorPool.query("UPDATE transactions SET status = 'PREPARING' WHERE transaction_id = ?", [transactionId]);
  const phase1Start = Date.now();

  const prepareResults = await Promise.all([
    accountPrepare(transactionId, fromAccount, 'DEBIT', amount),
    accountPrepare(transactionId + '-credit', toAccount, 'CREDIT', amount),
    paymentPrepare(transactionId, fromAccount, toAccount, amount)
  ]);

  const phase1Duration = Date.now() - phase1Start;

  console.log(`\n  [Phase 1 Results] (${phase1Duration}ms):`);
  prepareResults.forEach(r => console.log(`    ${r.participant}: ${r.vote}${r.reason ? ' - ' + r.reason : ''}`));

  // DECISION
  const allVotedYes = prepareResults.every(r => r.vote === 'YES');
  const decision = allVotedYes ? 'COMMIT' : 'ABORT';
  console.log(`\n  [DECISION]: ${decision}`);

  // PHASE 2
  const phase2Start = Date.now();

  if (allVotedYes) {
    console.log(`\n  [Phase 2: COMMIT]\n`);
    await Promise.all([
      accountCommit(transactionId, fromAccount, 'DEBIT', amount),
      accountCommit(transactionId + '-credit', toAccount, 'CREDIT', amount),
      paymentCommit(transactionId, fromAccount, toAccount, amount)
    ]);
  } else {
    console.log(`\n  [Phase 2: ABORT]\n`);
    await Promise.all([
      accountAbort(transactionId, fromAccount, 'DEBIT', amount),
      accountAbort(transactionId + '-credit', toAccount, 'CREDIT', amount),
      paymentAbort(transactionId)
    ]);
  }

  const phase2Duration = Date.now() - phase2Start;
  const totalDuration = Date.now() - startTime;
  const finalStatus = allVotedYes ? 'COMMITTED' : 'ABORTED';

  await db.coordinatorPool.query(
    'UPDATE transactions SET status = ?, decision = ?, phase1_duration = ?, phase2_duration = ?, total_duration = ?, completed_at = NOW() WHERE transaction_id = ?',
    [finalStatus, decision, phase1Duration, phase2Duration, totalDuration, transactionId]
  );

  console.log(`\n[2PC Coordinator] ===== ${finalStatus} (${totalDuration}ms) =====\n`);

  const [rows] = await db.coordinatorPool.query('SELECT * FROM transactions WHERE transaction_id = ?', [transactionId]);
  return rows[0];
}

// ============================================================
// API ROUTES
// ============================================================

app.post('/transfer', async (req, res) => {
  const { fromAccount, toAccount, amount } = req.body;
  if (!fromAccount || !toAccount || !amount) {
    return res.status(400).json({ error: 'Missing required fields: fromAccount, toAccount, amount' });
  }

  transferAttemptCount++;
  const transactionId = uuidv4();
  const willFail = transferAttemptCount % 3 === 0;

  await db.coordinatorPool.query(
    'INSERT INTO transactions (transaction_id, from_account, to_account, amount, status, attempt_number, will_fail) VALUES (?,?,?,?,?,?,?)',
    [transactionId, fromAccount, toAccount, parseFloat(amount), 'INITIATED', transferAttemptCount, willFail]
  );

  const txn = await executeTransfer(transactionId, fromAccount, toAccount, parseFloat(amount));

  const response = {
    id: txn.transaction_id, fromAccount: txn.from_account, toAccount: txn.to_account,
    amount: parseFloat(txn.amount), status: txn.status, attemptNumber: txn.attempt_number, willFail: !!txn.will_fail,
    phases: { prepare: { duration: txn.phase1_duration }, decision: txn.decision, commit: { duration: txn.phase2_duration } },
    timing: { phase1: txn.phase1_duration, phase2: txn.phase2_duration, total: txn.total_duration },
    createdAt: txn.created_at, completedAt: txn.completed_at
  };

  res.status(txn.status === 'COMMITTED' ? 200 : 409).json(response);
});

app.get('/transfer/:transactionId', async (req, res) => {
  const [rows] = await db.coordinatorPool.query('SELECT * FROM transactions WHERE transaction_id = ?', [req.params.transactionId]);
  if (rows.length === 0) return res.status(404).json({ error: 'Transaction not found' });
  res.json(rows[0]);
});

app.get('/transfers', async (req, res) => {
  const [rows] = await db.coordinatorPool.query('SELECT * FROM transactions ORDER BY id DESC LIMIT 50');
  res.json(rows.map(t => ({
    id: t.transaction_id, fromAccount: t.from_account, toAccount: t.to_account,
    amount: parseFloat(t.amount), status: t.status, decision: t.decision,
    timing: { phase1: t.phase1_duration, phase2: t.phase2_duration, total: t.total_duration },
    createdAt: t.created_at
  })));
});

app.get('/accounts', async (req, res) => {
  const [rows] = await db.accountPool.query('SELECT account_number, owner_name, balance, currency, locked FROM accounts ORDER BY id');
  res.json(rows.map(a => ({ ...a, balance: parseFloat(a.balance) })));
});

app.get('/payments', async (req, res) => {
  const [rows] = await db.paymentPool.query('SELECT * FROM payments ORDER BY id DESC');
  res.json(rows);
});

app.get('/transaction-log', async (req, res) => {
  const [accLogs] = await db.accountPool.query('SELECT * FROM transaction_log ORDER BY id DESC LIMIT 30');
  const [payLogs] = await db.paymentPool.query('SELECT * FROM transaction_log ORDER BY id DESC LIMIT 20');
  res.json([...accLogs, ...payLogs].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 50));
});

app.get('/health', async (req, res) => {
  const [rows] = await db.coordinatorPool.query('SELECT COUNT(*) as total, SUM(status="COMMITTED") as committed, SUM(status="ABORTED") as aborted FROM transactions');
  res.json({ status: 'ok', service: '2pc-pattern', database: 'MySQL', ...rows[0], databases: ['tpc_account_service', 'tpc_payment_service', 'tpc_coordinator'] });
});

app.post('/reset', async (req, res) => {
  await db.accountPool.query('DELETE FROM transaction_log');
  await db.accountPool.query('UPDATE accounts SET balance = CASE account_number WHEN "ACC-001" THEN 10000 WHEN "ACC-002" THEN 5000 WHEN "ACC-003" THEN 7500 END, locked = FALSE, lock_transaction_id = NULL');
  await db.paymentPool.query('DELETE FROM payments');
  await db.paymentPool.query('DELETE FROM transaction_log');
  await db.coordinatorPool.query('DELETE FROM transactions');
  transferAttemptCount = 0;
  res.json({ message: 'All databases reset to initial state' });
});

// ============================================================
// START
// ============================================================
const PORT = process.env.PORT || 4000;

(async () => {
  try {
    db = await initDatabase();
    const [countResult] = await db.coordinatorPool.query('SELECT COUNT(*) as cnt FROM transactions');
    transferAttemptCount = countResult[0].cnt;

    app.listen(PORT, () => {
      console.log(`\n[2PC Pattern Service] Running on http://localhost:${PORT}`);
      console.log(`  Database: MySQL (database-per-service pattern)`);
      console.log(`    - tpc_account_service  (Account Service)`);
      console.log(`    - tpc_payment_service  (Payment Service)`);
      console.log(`    - tpc_coordinator      (Coordinator State)\n`);
    });
  } catch (err) {
    console.error('[ERROR] Failed to connect to MySQL:', err.message);
    console.error('Make sure MySQL is running and accessible.');
    console.error('Set env vars: DB_HOST, DB_PORT, DB_USER, DB_PASSWORD');
    process.exit(1);
  }
})();
