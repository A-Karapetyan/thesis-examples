const express = require('express');
const { Pool } = require('pg');
const amqp = require('amqplib');

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

let channel;

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS accounts (
      id SERIAL PRIMARY KEY,
      account_number VARCHAR(20) UNIQUE NOT NULL,
      owner_name VARCHAR(100) NOT NULL,
      balance DECIMAL(15, 2) NOT NULL DEFAULT 0,
      currency VARCHAR(3) DEFAULT 'USD',
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS account_transactions (
      id SERIAL PRIMARY KEY,
      account_number VARCHAR(20) NOT NULL,
      saga_id VARCHAR(50),
      type VARCHAR(20) NOT NULL,
      amount DECIMAL(15, 2) NOT NULL,
      status VARCHAR(20) DEFAULT 'completed',
      created_at TIMESTAMP DEFAULT NOW()
    );

    INSERT INTO accounts (account_number, owner_name, balance)
    VALUES 
      ('ACC-001', 'Alice Johnson', 10000.00),
      ('ACC-002', 'Bob Smith', 5000.00),
      ('ACC-003', 'Charlie Brown', 7500.00)
    ON CONFLICT (account_number) DO NOTHING;
  `);
  console.log('[Account Service] Database initialized');
}

async function connectRabbitMQ() {
  const maxRetries = 10;
  for (let i = 0; i < maxRetries; i++) {
    try {
      const connection = await amqp.connect(process.env.RABBITMQ_URL);
      channel = await connection.createChannel();
      await channel.assertQueue('account.debit', { durable: true });
      await channel.assertQueue('account.credit', { durable: true });
      await channel.assertQueue('account.compensate.debit', { durable: true });
      await channel.assertQueue('saga.events', { durable: true });

      channel.consume('account.debit', handleDebit);
      channel.consume('account.credit', handleCredit);
      channel.consume('account.compensate.debit', handleCompensateDebit);

      console.log('[Account Service] Connected to RabbitMQ');
      return;
    } catch (err) {
      console.log(`[Account Service] RabbitMQ connection attempt ${i + 1}/${maxRetries}...`);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  throw new Error('Failed to connect to RabbitMQ');
}

async function handleDebit(msg) {
  const { sagaId, fromAccount, amount } = JSON.parse(msg.content.toString());
  console.log(`[Account Service] Processing DEBIT: ${amount} from ${fromAccount} (Saga: ${sagaId})`);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      'SELECT balance FROM accounts WHERE account_number = $1 FOR UPDATE',
      [fromAccount]
    );

    if (result.rows.length === 0) {
      throw new Error(`Account ${fromAccount} not found`);
    }

    if (parseFloat(result.rows[0].balance) < amount) {
      throw new Error(`Insufficient balance in ${fromAccount}`);
    }

    await client.query(
      'UPDATE accounts SET balance = balance - $1 WHERE account_number = $2',
      [amount, fromAccount]
    );

    await client.query(
      'INSERT INTO account_transactions (account_number, saga_id, type, amount, status) VALUES ($1, $2, $3, $4, $5)',
      [fromAccount, sagaId, 'DEBIT', amount, 'completed']
    );

    await client.query('COMMIT');

    channel.sendToQueue('saga.events', Buffer.from(JSON.stringify({
      sagaId,
      step: 'DEBIT',
      status: 'SUCCESS',
      data: { fromAccount, amount }
    })));

    console.log(`[Account Service] DEBIT SUCCESS: ${amount} from ${fromAccount}`);
  } catch (error) {
    await client.query('ROLLBACK');
    console.log(`[Account Service] DEBIT FAILED: ${error.message}`);

    channel.sendToQueue('saga.events', Buffer.from(JSON.stringify({
      sagaId,
      step: 'DEBIT',
      status: 'FAILED',
      error: error.message
    })));
  } finally {
    client.release();
  }

  channel.ack(msg);
}

async function handleCredit(msg) {
  const { sagaId, toAccount, amount } = JSON.parse(msg.content.toString());
  console.log(`[Account Service] Processing CREDIT: ${amount} to ${toAccount} (Saga: ${sagaId})`);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      'SELECT id FROM accounts WHERE account_number = $1',
      [toAccount]
    );

    if (result.rows.length === 0) {
      throw new Error(`Account ${toAccount} not found`);
    }

    await client.query(
      'UPDATE accounts SET balance = balance + $1 WHERE account_number = $2',
      [amount, toAccount]
    );

    await client.query(
      'INSERT INTO account_transactions (account_number, saga_id, type, amount, status) VALUES ($1, $2, $3, $4, $5)',
      [toAccount, sagaId, 'CREDIT', amount, 'completed']
    );

    await client.query('COMMIT');

    channel.sendToQueue('saga.events', Buffer.from(JSON.stringify({
      sagaId,
      step: 'CREDIT',
      status: 'SUCCESS',
      data: { toAccount, amount }
    })));

    console.log(`[Account Service] CREDIT SUCCESS: ${amount} to ${toAccount}`);
  } catch (error) {
    await client.query('ROLLBACK');
    console.log(`[Account Service] CREDIT FAILED: ${error.message}`);

    channel.sendToQueue('saga.events', Buffer.from(JSON.stringify({
      sagaId,
      step: 'CREDIT',
      status: 'FAILED',
      error: error.message
    })));
  } finally {
    client.release();
  }

  channel.ack(msg);
}

async function handleCompensateDebit(msg) {
  const { sagaId, fromAccount, amount } = JSON.parse(msg.content.toString());
  console.log(`[Account Service] COMPENSATING DEBIT: Refunding ${amount} to ${fromAccount} (Saga: ${sagaId})`);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      'UPDATE accounts SET balance = balance + $1 WHERE account_number = $2',
      [amount, fromAccount]
    );

    await client.query(
      'INSERT INTO account_transactions (account_number, saga_id, type, amount, status) VALUES ($1, $2, $3, $4, $5)',
      [fromAccount, sagaId, 'COMPENSATION', amount, 'compensated']
    );

    await client.query('COMMIT');

    channel.sendToQueue('saga.events', Buffer.from(JSON.stringify({
      sagaId,
      step: 'COMPENSATE_DEBIT',
      status: 'SUCCESS',
      data: { fromAccount, amount }
    })));

    console.log(`[Account Service] COMPENSATION SUCCESS: ${amount} refunded to ${fromAccount}`);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error(`[Account Service] COMPENSATION FAILED: ${error.message}`);
  } finally {
    client.release();
  }

  channel.ack(msg);
}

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

app.get('/accounts/:accountNumber/transactions', async (req, res) => {
  const result = await pool.query(
    'SELECT * FROM account_transactions WHERE account_number = $1 ORDER BY created_at DESC',
    [req.params.accountNumber]
  );
  res.json(result.rows);
});

async function start() {
  await initDB();
  await connectRabbitMQ();
  app.listen(process.env.PORT, () => {
    console.log(`[Account Service] Running on port ${process.env.PORT}`);
  });
}

start().catch(console.error);
