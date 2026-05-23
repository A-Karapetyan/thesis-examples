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

const preparedTransactions = new Map();

async function initDB() {
  const maxRetries = 10;
  for (let i = 0; i < maxRetries; i++) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS payments (
          id SERIAL PRIMARY KEY,
          transaction_id VARCHAR(50) NOT NULL,
          from_account VARCHAR(20) NOT NULL,
          to_account VARCHAR(20) NOT NULL,
          amount DECIMAL(15, 2) NOT NULL,
          status VARCHAR(20) DEFAULT 'pending',
          created_at TIMESTAMP DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS transaction_log (
          id SERIAL PRIMARY KEY,
          transaction_id VARCHAR(50) NOT NULL,
          phase VARCHAR(20) NOT NULL,
          status VARCHAR(20) NOT NULL,
          details TEXT,
          created_at TIMESTAMP DEFAULT NOW()
        );
      `);
      console.log('[2PC Payment Service] Database initialized');
      return;
    } catch (err) {
      console.log(`[2PC Payment Service] DB init attempt ${i + 1}/${maxRetries}...`);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
}

/**
 * PHASE 1: PREPARE
 * Validate the payment and vote YES/NO
 */
app.post('/prepare', async (req, res) => {
  const { transactionId, fromAccount, toAccount, amount } = req.body;
  const startTime = Date.now();

  console.log(`[2PC Payment Service] PHASE 1 - PREPARE: txn=${transactionId}, ${amount} from ${fromAccount} to ${toAccount}`);

  try {
    // Validate payment rules
    if (amount > 50000) {
      throw new Error('Payment amount exceeds maximum limit of 50,000');
    }

    if (amount <= 0) {
      throw new Error('Payment amount must be positive');
    }

    if (fromAccount === toAccount) {
      throw new Error('Cannot transfer to the same account');
    }

    // Simulate fraud detection delay (represents real-world latency)
    await new Promise(r => setTimeout(r, 50));

    // Log the prepare vote
    await pool.query(
      'INSERT INTO transaction_log (transaction_id, phase, status, details) VALUES ($1, $2, $3, $4)',
      [transactionId, 'PREPARE', 'VOTED_YES', JSON.stringify({ fromAccount, toAccount, amount })]
    );

    // Store prepared transaction
    preparedTransactions.set(transactionId, {
      fromAccount,
      toAccount,
      amount,
      preparedAt: new Date().toISOString()
    });

    const duration = Date.now() - startTime;
    console.log(`[2PC Payment Service] VOTE: YES for txn=${transactionId} (${duration}ms)`);

    res.json({
      vote: 'YES',
      transactionId,
      participant: 'payment-service',
      duration
    });
  } catch (error) {
    const duration = Date.now() - startTime;
    console.log(`[2PC Payment Service] VOTE: NO for txn=${transactionId} - ${error.message} (${duration}ms)`);

    await pool.query(
      'INSERT INTO transaction_log (transaction_id, phase, status, details) VALUES ($1, $2, $3, $4)',
      [transactionId, 'PREPARE', 'VOTED_NO', error.message]
    ).catch(() => {});

    res.json({
      vote: 'NO',
      transactionId,
      participant: 'payment-service',
      reason: error.message,
      duration
    });
  }
});

/**
 * PHASE 2: COMMIT
 * Record the payment as completed
 */
app.post('/commit', async (req, res) => {
  const { transactionId } = req.body;
  const startTime = Date.now();

  console.log(`[2PC Payment Service] PHASE 2 - COMMIT: txn=${transactionId}`);

  const prepared = preparedTransactions.get(transactionId);
  if (!prepared) {
    return res.status(404).json({ error: 'No prepared transaction found' });
  }

  try {
    await pool.query(
      "INSERT INTO payments (transaction_id, from_account, to_account, amount, status) VALUES ($1, $2, $3, $4, 'completed')",
      [transactionId, prepared.fromAccount, prepared.toAccount, prepared.amount]
    );

    await pool.query(
      'INSERT INTO transaction_log (transaction_id, phase, status, details) VALUES ($1, $2, $3, $4)',
      [transactionId, 'COMMIT', 'COMMITTED', 'Payment recorded successfully']
    );

    preparedTransactions.delete(transactionId);

    const duration = Date.now() - startTime;
    console.log(`[2PC Payment Service] COMMITTED txn=${transactionId} (${duration}ms)`);

    res.json({
      status: 'COMMITTED',
      transactionId,
      participant: 'payment-service',
      duration
    });
  } catch (error) {
    console.error(`[2PC Payment Service] COMMIT FAILED: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

/**
 * PHASE 2: ABORT
 * Discard the payment
 */
app.post('/abort', async (req, res) => {
  const { transactionId } = req.body;
  const startTime = Date.now();

  console.log(`[2PC Payment Service] PHASE 2 - ABORT: txn=${transactionId}`);

  const prepared = preparedTransactions.get(transactionId);

  await pool.query(
    'INSERT INTO transaction_log (transaction_id, phase, status, details) VALUES ($1, $2, $3, $4)',
    [transactionId, 'ABORT', 'ABORTED', 'Transaction aborted by coordinator']
  ).catch(() => {});

  preparedTransactions.delete(transactionId);

  const duration = Date.now() - startTime;
  console.log(`[2PC Payment Service] ABORTED txn=${transactionId} (${duration}ms)`);

  res.json({
    status: 'ABORTED',
    transactionId,
    participant: 'payment-service',
    duration
  });
});

app.get('/payments', async (req, res) => {
  const result = await pool.query('SELECT * FROM payments ORDER BY created_at DESC');
  res.json(result.rows);
});

app.get('/transaction-log', async (req, res) => {
  const result = await pool.query('SELECT * FROM transaction_log ORDER BY created_at DESC');
  res.json(result.rows);
});

async function start() {
  await initDB();
  app.listen(process.env.PORT, () => {
    console.log(`[2PC Payment Service] Running on port ${process.env.PORT}`);
  });
}

start().catch(console.error);
