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
    CREATE TABLE IF NOT EXISTS payments (
      id SERIAL PRIMARY KEY,
      saga_id VARCHAR(50) UNIQUE NOT NULL,
      from_account VARCHAR(20) NOT NULL,
      to_account VARCHAR(20) NOT NULL,
      amount DECIMAL(15, 2) NOT NULL,
      status VARCHAR(20) DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);
  console.log('[Payment Service] Database initialized');
}

async function connectRabbitMQ() {
  const maxRetries = 10;
  for (let i = 0; i < maxRetries; i++) {
    try {
      const connection = await amqp.connect(process.env.RABBITMQ_URL);
      channel = await connection.createChannel();
      await channel.assertQueue('payment.process', { durable: true });
      await channel.assertQueue('payment.compensate', { durable: true });
      await channel.assertQueue('saga.events', { durable: true });

      channel.consume('payment.process', handlePayment);
      channel.consume('payment.compensate', handleCompensatePayment);

      console.log('[Payment Service] Connected to RabbitMQ');
      return;
    } catch (err) {
      console.log(`[Payment Service] RabbitMQ connection attempt ${i + 1}/${maxRetries}...`);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  throw new Error('Failed to connect to RabbitMQ');
}

async function handlePayment(msg) {
  const { sagaId, fromAccount, toAccount, amount } = JSON.parse(msg.content.toString());
  console.log(`[Payment Service] Processing payment: ${amount} from ${fromAccount} to ${toAccount} (Saga: ${sagaId})`);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Validate payment (simulate fraud check, limits, etc.)
    if (amount > 50000) {
      throw new Error('Payment amount exceeds maximum limit of 50,000');
    }

    if (amount <= 0) {
      throw new Error('Payment amount must be positive');
    }

    if (fromAccount === toAccount) {
      throw new Error('Cannot transfer to the same account');
    }

    await client.query(
      `INSERT INTO payments (saga_id, from_account, to_account, amount, status) 
       VALUES ($1, $2, $3, $4, 'approved')`,
      [sagaId, fromAccount, toAccount, amount]
    );

    await client.query('COMMIT');

    // Simulate processing delay (real-world payment gateway)
    await new Promise(r => setTimeout(r, 100));

    channel.sendToQueue('saga.events', Buffer.from(JSON.stringify({
      sagaId,
      step: 'PAYMENT_VALIDATION',
      status: 'SUCCESS',
      data: { fromAccount, toAccount, amount }
    })));

    console.log(`[Payment Service] Payment APPROVED for Saga: ${sagaId}`);
  } catch (error) {
    await client.query('ROLLBACK');
    console.log(`[Payment Service] Payment REJECTED: ${error.message}`);

    channel.sendToQueue('saga.events', Buffer.from(JSON.stringify({
      sagaId,
      step: 'PAYMENT_VALIDATION',
      status: 'FAILED',
      error: error.message
    })));
  } finally {
    client.release();
  }

  channel.ack(msg);
}

async function handleCompensatePayment(msg) {
  const { sagaId } = JSON.parse(msg.content.toString());
  console.log(`[Payment Service] COMPENSATING payment for Saga: ${sagaId}`);

  try {
    await pool.query(
      "UPDATE payments SET status = 'cancelled', updated_at = NOW() WHERE saga_id = $1",
      [sagaId]
    );

    channel.sendToQueue('saga.events', Buffer.from(JSON.stringify({
      sagaId,
      step: 'COMPENSATE_PAYMENT',
      status: 'SUCCESS'
    })));

    console.log(`[Payment Service] Payment CANCELLED for Saga: ${sagaId}`);
  } catch (error) {
    console.error(`[Payment Service] COMPENSATION FAILED: ${error.message}`);
  }

  channel.ack(msg);
}

app.get('/payments', async (req, res) => {
  const result = await pool.query('SELECT * FROM payments ORDER BY created_at DESC');
  res.json(result.rows);
});

app.get('/payments/:sagaId', async (req, res) => {
  const result = await pool.query(
    'SELECT * FROM payments WHERE saga_id = $1',
    [req.params.sagaId]
  );
  if (result.rows.length === 0) return res.status(404).json({ error: 'Payment not found' });
  res.json(result.rows[0]);
});

async function start() {
  await initDB();
  await connectRabbitMQ();
  app.listen(process.env.PORT, () => {
    console.log(`[Payment Service] Running on port ${process.env.PORT}`);
  });
}

start().catch(console.error);
