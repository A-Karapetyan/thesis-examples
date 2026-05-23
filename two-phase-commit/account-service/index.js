const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Store prepared transactions that are waiting for commit/abort
const preparedTransactions = new Map();

async function initDB() {
  const maxRetries = 10;
  for (let i = 0; i < maxRetries; i++) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS accounts (
          id SERIAL PRIMARY KEY,
          account_number VARCHAR(20) UNIQUE NOT NULL,
          owner_name VARCHAR(100) NOT NULL,
          balance DECIMAL(15, 2) NOT NULL DEFAULT 0,
          currency VARCHAR(3) DEFAULT 'USD',
          locked BOOLEAN DEFAULT FALSE,
          lock_transaction_id VARCHAR(50),
          created_at TIMESTAMP DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS transaction_log (
          id SERIAL PRIMARY KEY,
          transaction_id VARCHAR(50) NOT NULL,
          account_number VARCHAR(20) NOT NULL,
          operation VARCHAR(20) NOT NULL,
          amount DECIMAL(15, 2) NOT NULL,
          phase VARCHAR(20) NOT NULL,
          status VARCHAR(20) NOT NULL,
          created_at TIMESTAMP DEFAULT NOW()
        );

        INSERT INTO accounts (account_number, owner_name, balance)
        VALUES 
          ('ACC-001', 'Alice Johnson', 10000.00),
          ('ACC-002', 'Bob Smith', 5000.00),
          ('ACC-003', 'Charlie Brown', 7500.00)
        ON CONFLICT (account_number) DO NOTHING;
      `);
      console.log('[2PC Account Service] Database initialized');
      return;
    } catch (err) {
      console.log(`[2PC Account Service] DB init attempt ${i + 1}/${maxRetries}...`);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
}

/**
 * PHASE 1: PREPARE
 * The coordinator asks this participant to prepare for the transaction.
 * We validate the operation, acquire locks, and log the prepare.
 * If we can proceed, we vote YES. Otherwise, we vote NO.
 */
app.post('/prepare', async (req, res) => {
  const { transactionId, accountNumber, operation, amount } = req.body;
  const startTime = Date.now();

  console.log(`[2PC Account Service] PHASE 1 - PREPARE: txn=${transactionId}, ${operation} ${amount} on ${accountNumber}`);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Acquire lock on the account (simulates resource locking in 2PC)
    const accountResult = await client.query(
      'SELECT * FROM accounts WHERE account_number = $1 FOR UPDATE',
      [accountNumber]
    );

    if (accountResult.rows.length === 0) {
      throw new Error(`Account ${accountNumber} not found`);
    }

    const account = accountResult.rows[0];

    // Check if account is already locked by another transaction
    if (account.locked && account.lock_transaction_id !== transactionId) {
      throw new Error(`Account ${accountNumber} is locked by transaction ${account.lock_transaction_id}`);
    }

    // Validate the operation
    if (operation === 'DEBIT' && parseFloat(account.balance) < amount) {
      throw new Error(`Insufficient balance: ${account.balance} < ${amount}`);
    }

    // Lock the account for this transaction
    await client.query(
      'UPDATE accounts SET locked = TRUE, lock_transaction_id = $1 WHERE account_number = $2',
      [transactionId, accountNumber]
    );

    // Log the prepare phase
    await client.query(
      'INSERT INTO transaction_log (transaction_id, account_number, operation, amount, phase, status) VALUES ($1, $2, $3, $4, $5, $6)',
      [transactionId, accountNumber, operation, amount, 'PREPARE', 'VOTED_YES']
    );

    await client.query('COMMIT');

    // Store the prepared transaction details
    preparedTransactions.set(transactionId, {
      accountNumber,
      operation,
      amount,
      preparedAt: new Date().toISOString()
    });

    const duration = Date.now() - startTime;
    console.log(`[2PC Account Service] VOTE: YES for txn=${transactionId} (${duration}ms)`);

    res.json({
      vote: 'YES',
      transactionId,
      participant: 'account-service',
      duration
    });
  } catch (error) {
    await client.query('ROLLBACK');
    const duration = Date.now() - startTime;
    console.log(`[2PC Account Service] VOTE: NO for txn=${transactionId} - ${error.message} (${duration}ms)`);

    // Log the failed prepare
    await pool.query(
      'INSERT INTO transaction_log (transaction_id, account_number, operation, amount, phase, status) VALUES ($1, $2, $3, $4, $5, $6)',
      [transactionId, accountNumber, operation, amount, 'PREPARE', 'VOTED_NO']
    ).catch(() => {});

    res.json({
      vote: 'NO',
      transactionId,
      participant: 'account-service',
      reason: error.message,
      duration
    });
  } finally {
    client.release();
  }
});

/**
 * PHASE 2: COMMIT
 * The coordinator tells us to commit. We apply the actual change
 * and release the lock.
 */
app.post('/commit', async (req, res) => {
  const { transactionId } = req.body;
  const startTime = Date.now();

  console.log(`[2PC Account Service] PHASE 2 - COMMIT: txn=${transactionId}`);

  const prepared = preparedTransactions.get(transactionId);
  if (!prepared) {
    return res.status(404).json({ error: 'No prepared transaction found' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Apply the actual operation
    if (prepared.operation === 'DEBIT') {
      await client.query(
        'UPDATE accounts SET balance = balance - $1, locked = FALSE, lock_transaction_id = NULL WHERE account_number = $2',
        [prepared.amount, prepared.accountNumber]
      );
    } else if (prepared.operation === 'CREDIT') {
      await client.query(
        'UPDATE accounts SET balance = balance + $1, locked = FALSE, lock_transaction_id = NULL WHERE account_number = $2',
        [prepared.amount, prepared.accountNumber]
      );
    }

    // Log the commit
    await client.query(
      'INSERT INTO transaction_log (transaction_id, account_number, operation, amount, phase, status) VALUES ($1, $2, $3, $4, $5, $6)',
      [transactionId, prepared.accountNumber, prepared.operation, prepared.amount, 'COMMIT', 'COMMITTED']
    );

    await client.query('COMMIT');

    preparedTransactions.delete(transactionId);

    const duration = Date.now() - startTime;
    console.log(`[2PC Account Service] COMMITTED txn=${transactionId} (${duration}ms)`);

    res.json({
      status: 'COMMITTED',
      transactionId,
      participant: 'account-service',
      duration
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error(`[2PC Account Service] COMMIT FAILED: ${error.message}`);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

/**
 * PHASE 2: ABORT
 * The coordinator tells us to abort. We release locks and
 * discard the prepared transaction.
 */
app.post('/abort', async (req, res) => {
  const { transactionId } = req.body;
  const startTime = Date.now();

  console.log(`[2PC Account Service] PHASE 2 - ABORT: txn=${transactionId}`);

  const prepared = preparedTransactions.get(transactionId);
  if (!prepared) {
    return res.json({ status: 'ABORTED', transactionId, message: 'Nothing to abort' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Release the lock
    await client.query(
      'UPDATE accounts SET locked = FALSE, lock_transaction_id = NULL WHERE account_number = $1 AND lock_transaction_id = $2',
      [prepared.accountNumber, transactionId]
    );

    // Log the abort
    await client.query(
      'INSERT INTO transaction_log (transaction_id, account_number, operation, amount, phase, status) VALUES ($1, $2, $3, $4, $5, $6)',
      [transactionId, prepared.accountNumber, prepared.operation, prepared.amount, 'ABORT', 'ABORTED']
    );

    await client.query('COMMIT');

    preparedTransactions.delete(transactionId);

    const duration = Date.now() - startTime;
    console.log(`[2PC Account Service] ABORTED txn=${transactionId} (${duration}ms)`);

    res.json({
      status: 'ABORTED',
      transactionId,
      participant: 'account-service',
      duration
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error(`[2PC Account Service] ABORT FAILED: ${error.message}`);
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
});

app.get('/accounts', async (req, res) => {
  const result = await pool.query('SELECT * FROM accounts ORDER BY id');
  res.json(result.rows);
});

app.get('/accounts/:accountNumber', async (req, res) => {
  const result = await pool.query(
    'SELECT * FROM accounts WHERE account_number = $1',
    [req.params.accountNumber]
  );
  if (result.rows.length === 0) return res.status(404).json({ error: 'Account not found' });
  res.json(result.rows[0]);
});

app.get('/transaction-log', async (req, res) => {
  const result = await pool.query('SELECT * FROM transaction_log ORDER BY created_at DESC');
  res.json(result.rows);
});

async function start() {
  await initDB();
  app.listen(process.env.PORT, () => {
    console.log(`[2PC Account Service] Running on port ${process.env.PORT}`);
  });
}

start().catch(console.error);
