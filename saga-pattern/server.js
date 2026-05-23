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

let db; // { accountPool, paymentPool, notifPool, orchPool }
let transferAttemptCount = 0;

const SAGA_STEPS = ['PAYMENT_VALIDATION', 'DEBIT', 'CREDIT', 'NOTIFICATION'];

// ============================================================
// SERVICE: Payment Validation (uses saga_payment_service DB)
// ============================================================
function paymentValidation(sagaId, fromAccount, toAccount, amount) {
  return new Promise((resolve) => {
    setTimeout(async () => {
      console.log(`  [Payment Service] Validating payment: ${amount} USD from ${fromAccount} to ${toAccount}`);

      if (amount > 50000) { resolve({ success: false, error: 'Payment amount exceeds maximum limit of 50,000' }); return; }
      if (amount <= 0) { resolve({ success: false, error: 'Payment amount must be positive' }); return; }
      if (fromAccount === toAccount) { resolve({ success: false, error: 'Cannot transfer to the same account' }); return; }

      await db.paymentPool.query(
        'INSERT INTO payments (saga_id, from_account, to_account, amount, status) VALUES (?, ?, ?, ?, ?)',
        [sagaId, fromAccount, toAccount, amount, 'approved']
      );

      resolve({ success: true });
    }, 50 + Math.random() * 100);
  });
}

// ============================================================
// SERVICE: Account Debit (uses saga_account_service DB)
// ============================================================
function accountDebit(sagaId, fromAccount, amount) {
  return new Promise((resolve) => {
    setTimeout(async () => {
      console.log(`  [Account Service] Debiting ${amount} from ${fromAccount}`);

      const [rows] = await db.accountPool.query(
        'SELECT balance FROM accounts WHERE account_number = ? FOR UPDATE', [fromAccount]
      );
      if (rows.length === 0) { resolve({ success: false, error: `Account ${fromAccount} not found` }); return; }
      if (parseFloat(rows[0].balance) < amount) {
        resolve({ success: false, error: `Insufficient balance: ${rows[0].balance} < ${amount}` }); return;
      }

      await db.accountPool.query('UPDATE accounts SET balance = balance - ? WHERE account_number = ?', [amount, fromAccount]);
      await db.accountPool.query(
        'INSERT INTO transactions (account_number, saga_id, type, amount, status) VALUES (?, ?, ?, ?, ?)',
        [fromAccount, sagaId, 'DEBIT', amount, 'completed']
      );

      resolve({ success: true });
    }, 30 + Math.random() * 80);
  });
}

// ============================================================
// SERVICE: Account Credit (uses saga_account_service DB)
// ============================================================
function accountCredit(sagaId, toAccount, amount) {
  return new Promise((resolve) => {
    setTimeout(async () => {
      console.log(`  [Account Service] Crediting ${amount} to ${toAccount}`);

      // Simulate failure on every 3rd attempt
      if (transferAttemptCount % 3 === 0) {
        console.log(`  [Account Service] !! SIMULATED FAILURE: Credit service temporarily unavailable`);
        resolve({ success: false, error: 'Credit service temporarily unavailable (simulated failure every 3rd attempt)' });
        return;
      }

      const [rows] = await db.accountPool.query('SELECT id FROM accounts WHERE account_number = ?', [toAccount]);
      if (rows.length === 0) { resolve({ success: false, error: `Account ${toAccount} not found` }); return; }

      await db.accountPool.query('UPDATE accounts SET balance = balance + ? WHERE account_number = ?', [amount, toAccount]);
      await db.accountPool.query(
        'INSERT INTO transactions (account_number, saga_id, type, amount, status) VALUES (?, ?, ?, ?, ?)',
        [toAccount, sagaId, 'CREDIT', amount, 'completed']
      );

      resolve({ success: true });
    }, 30 + Math.random() * 80);
  });
}

// ============================================================
// COMPENSATION FUNCTIONS
// ============================================================
function compensateDebit(sagaId, fromAccount, amount) {
  return new Promise((resolve) => {
    setTimeout(async () => {
      console.log(`  [Account Service] COMPENSATING: Refunding ${amount} to ${fromAccount}`);
      await db.accountPool.query('UPDATE accounts SET balance = balance + ? WHERE account_number = ?', [amount, fromAccount]);
      await db.accountPool.query(
        'INSERT INTO transactions (account_number, saga_id, type, amount, status) VALUES (?, ?, ?, ?, ?)',
        [fromAccount, sagaId, 'COMPENSATION', amount, 'compensated']
      );
      resolve({ success: true });
    }, 20);
  });
}

function compensatePayment(sagaId) {
  return new Promise((resolve) => {
    setTimeout(async () => {
      console.log(`  [Payment Service] COMPENSATING: Cancelling payment record`);
      await db.paymentPool.query("UPDATE payments SET status = 'cancelled' WHERE saga_id = ?", [sagaId]);
      resolve({ success: true });
    }, 20);
  });
}

// ============================================================
// SAGA ORCHESTRATOR
// ============================================================
async function executeSaga(sagaId, fromAccount, toAccount, amount) {
  const startTime = Date.now();

  console.log(`\n[Orchestrator] ===== SAGA STARTED =====`);
  console.log(`  ID: ${sagaId}`);
  console.log(`  Transfer: ${amount} USD from ${fromAccount} to ${toAccount}`);
  console.log(`  Steps: ${SAGA_STEPS.join(' -> ')}\n`);

  // Step 1: Payment Validation
  const payResult = await paymentValidation(sagaId, fromAccount, toAccount, amount);
  await db.orchPool.query('INSERT INTO saga_events (saga_id, step, status, duration, error) VALUES (?, ?, ?, ?, ?)',
    [sagaId, 'PAYMENT_VALIDATION', payResult.success ? 'SUCCESS' : 'FAILED', Date.now() - startTime, payResult.error || null]);

  if (!payResult.success) {
    await db.orchPool.query("UPDATE sagas SET status = 'FAILED', completed_at = NOW(), total_duration = ? WHERE saga_id = ?", [Date.now() - startTime, sagaId]);
    console.log(`  [Orchestrator] Step 1 FAILED: ${payResult.error}\n`);
    return;
  }
  console.log(`  [Orchestrator] Step 1 PASSED: Payment validated`);

  // Step 2: Debit
  const debitResult = await accountDebit(sagaId, fromAccount, amount);
  await db.orchPool.query('INSERT INTO saga_events (saga_id, step, status, duration, error) VALUES (?, ?, ?, ?, ?)',
    [sagaId, 'DEBIT', debitResult.success ? 'SUCCESS' : 'FAILED', Date.now() - startTime, debitResult.error || null]);

  if (!debitResult.success) {
    await db.orchPool.query("UPDATE sagas SET status = 'COMPENSATING' WHERE saga_id = ?", [sagaId]);
    console.log(`  [Orchestrator] Step 2 FAILED: ${debitResult.error}\n  Compensating...`);
    await compensatePayment(sagaId);
    await db.orchPool.query("UPDATE sagas SET status = 'COMPENSATED', completed_at = NOW(), total_duration = ? WHERE saga_id = ?", [Date.now() - startTime, sagaId]);
    return;
  }
  console.log(`  [Orchestrator] Step 2 PASSED: Account debited`);

  // Step 3: Credit
  const creditResult = await accountCredit(sagaId, toAccount, amount);
  await db.orchPool.query('INSERT INTO saga_events (saga_id, step, status, duration, error) VALUES (?, ?, ?, ?, ?)',
    [sagaId, 'CREDIT', creditResult.success ? 'SUCCESS' : 'FAILED', Date.now() - startTime, creditResult.error || null]);

  if (!creditResult.success) {
    await db.orchPool.query("UPDATE sagas SET status = 'COMPENSATING' WHERE saga_id = ?", [sagaId]);
    console.log(`  [Orchestrator] Step 3 FAILED: ${creditResult.error}\n  Compensating (reverse order)...`);
    await compensateDebit(sagaId, fromAccount, amount);
    await compensatePayment(sagaId);
    await db.orchPool.query("UPDATE sagas SET status = 'COMPENSATED', completed_at = NOW(), total_duration = ? WHERE saga_id = ?", [Date.now() - startTime, sagaId]);
    console.log(`  [Orchestrator] SAGA COMPENSATED\n`);
    return;
  }
  console.log(`  [Orchestrator] Step 3 PASSED: Account credited`);

  // Step 4: Notification
  await db.notifPool.query('INSERT INTO notifications (saga_id, type, recipient, message) VALUES (?, ?, ?, ?)',
    [sagaId, 'TRANSFER_SUCCESS', fromAccount, `Transfer of ${amount} USD to ${toAccount} completed successfully`]);
  await db.orchPool.query('INSERT INTO saga_events (saga_id, step, status, duration) VALUES (?, ?, ?, ?)',
    [sagaId, 'NOTIFICATION', 'SUCCESS', 5]);

  await db.orchPool.query("UPDATE sagas SET status = 'COMPLETED', completed_at = NOW(), total_duration = ? WHERE saga_id = ?", [Date.now() - startTime, sagaId]);

  console.log(`\n[Orchestrator] ===== SAGA COMPLETED (${Date.now() - startTime}ms) =====\n`);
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
  const sagaId = uuidv4();
  const willFail = transferAttemptCount % 3 === 0;

  await db.orchPool.query(
    'INSERT INTO sagas (saga_id, from_account, to_account, amount, status, attempt_number, will_fail) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [sagaId, fromAccount, toAccount, parseFloat(amount), 'STARTED', transferAttemptCount, willFail]
  );

  executeSaga(sagaId, fromAccount, toAccount, parseFloat(amount));

  res.status(202).json({ sagaId, status: 'STARTED', attemptNumber: transferAttemptCount, willFail, message: 'Transfer saga initiated. Track status via GET /transfer/:sagaId' });
});

app.get('/transfer/:sagaId', async (req, res) => {
  const [sagas] = await db.orchPool.query('SELECT * FROM sagas WHERE saga_id = ?', [req.params.sagaId]);
  if (sagas.length === 0) return res.status(404).json({ error: 'Saga not found' });

  const [events] = await db.orchPool.query('SELECT * FROM saga_events WHERE saga_id = ? ORDER BY id', [req.params.sagaId]);
  const saga = sagas[0];
  saga.steps = SAGA_STEPS.map(name => {
    const event = events.find(e => e.step === name);
    return { name, status: event ? (event.status === 'SUCCESS' ? 'completed' : 'failed') : 'pending', duration: event?.duration, error: event?.error };
  });
  saga.events = events;
  res.json(saga);
});

app.get('/transfers', async (req, res) => {
  const [rows] = await db.orchPool.query('SELECT * FROM sagas ORDER BY id DESC LIMIT 50');
  res.json(rows);
});

app.get('/accounts', async (req, res) => {
  const [rows] = await db.accountPool.query('SELECT * FROM accounts ORDER BY id');
  res.json(rows);
});

app.get('/accounts/:accountNumber/transactions', async (req, res) => {
  const [rows] = await db.accountPool.query('SELECT * FROM transactions WHERE account_number = ? ORDER BY id DESC', [req.params.accountNumber]);
  res.json(rows);
});

app.get('/payments', async (req, res) => {
  const [rows] = await db.paymentPool.query('SELECT * FROM payments ORDER BY id DESC');
  res.json(rows);
});

app.get('/notifications', async (req, res) => {
  const [rows] = await db.notifPool.query('SELECT * FROM notifications ORDER BY id DESC');
  res.json(rows);
});

app.get('/events', async (req, res) => {
  const [rows] = await db.orchPool.query('SELECT * FROM saga_events ORDER BY id DESC LIMIT 50');
  res.json(rows);
});

app.get('/health', async (req, res) => {
  const [rows] = await db.orchPool.query('SELECT COUNT(*) as cnt FROM sagas');
  res.json({ status: 'ok', service: 'saga-pattern', database: 'MySQL', totalSagas: rows[0].cnt, databases: ['saga_account_service', 'saga_payment_service', 'saga_notification_service', 'saga_orchestrator'] });
});

app.post('/reset', async (req, res) => {
  await db.accountPool.query('DELETE FROM transactions');
  await db.accountPool.query('UPDATE accounts SET balance = CASE account_number WHEN "ACC-001" THEN 10000 WHEN "ACC-002" THEN 5000 WHEN "ACC-003" THEN 7500 END');
  await db.paymentPool.query('DELETE FROM payments');
  await db.notifPool.query('DELETE FROM notifications');
  await db.orchPool.query('DELETE FROM saga_events');
  await db.orchPool.query('DELETE FROM sagas');
  transferAttemptCount = 0;
  res.json({ message: 'All databases reset to initial state' });
});

// ============================================================
// START
// ============================================================
const PORT = process.env.PORT || 3000;

(async () => {
  try {
    db = await initDatabase();
    const [countResult] = await db.orchPool.query('SELECT COUNT(*) as cnt FROM sagas');
    transferAttemptCount = countResult[0].cnt;

    app.listen(PORT, () => {
      console.log(`\n[Saga Pattern Service] Running on http://localhost:${PORT}`);
      console.log(`  Database: MySQL (database-per-service pattern)`);
      console.log(`    - saga_account_service      (Account Service)`);
      console.log(`    - saga_payment_service      (Payment Service)`);
      console.log(`    - saga_notification_service  (Notification Service)`);
      console.log(`    - saga_orchestrator          (Orchestrator State)\n`);
    });
  } catch (err) {
    console.error('[ERROR] Failed to connect to MySQL:', err.message);
    console.error('Make sure MySQL is running and accessible.');
    console.error('Set env vars: DB_HOST, DB_PORT, DB_USER, DB_PASSWORD');
    process.exit(1);
  }
})();
