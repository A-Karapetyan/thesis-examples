const mysql = require('mysql2/promise');

async function initDatabase() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'root'
  });

  // Create separate databases for each service (database-per-service pattern)
  await conn.query('CREATE DATABASE IF NOT EXISTS tpc_account_service');
  await conn.query('CREATE DATABASE IF NOT EXISTS tpc_payment_service');
  await conn.query('CREATE DATABASE IF NOT EXISTS tpc_coordinator');
  await conn.end();

  // Account Service DB
  const accountPool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'root',
    database: 'tpc_account_service'
  });

  await accountPool.query(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      account_number VARCHAR(20) UNIQUE NOT NULL,
      owner_name VARCHAR(100) NOT NULL,
      balance DECIMAL(15,2) NOT NULL DEFAULT 0.00,
      currency VARCHAR(3) DEFAULT 'USD',
      locked BOOLEAN DEFAULT FALSE,
      lock_transaction_id VARCHAR(50) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await accountPool.query(`
    CREATE TABLE IF NOT EXISTS transaction_log (
      id INT AUTO_INCREMENT PRIMARY KEY,
      transaction_id VARCHAR(50) NOT NULL,
      account_number VARCHAR(20),
      operation VARCHAR(20),
      amount DECIMAL(15,2),
      phase VARCHAR(20) NOT NULL,
      status VARCHAR(20) NOT NULL,
      reason TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_txn (transaction_id)
    )
  `);

  const [existing] = await accountPool.query('SELECT COUNT(*) as cnt FROM accounts');
  if (existing[0].cnt === 0) {
    await accountPool.query(`
      INSERT INTO accounts (account_number, owner_name, balance) VALUES
        ('ACC-001', 'Alice Johnson', 10000.00),
        ('ACC-002', 'Bob Smith', 5000.00),
        ('ACC-003', 'Charlie Brown', 7500.00)
    `);
  }

  // Payment Service DB
  const paymentPool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'root',
    database: 'tpc_payment_service'
  });

  await paymentPool.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      transaction_id VARCHAR(50) NOT NULL,
      from_account VARCHAR(20) NOT NULL,
      to_account VARCHAR(20) NOT NULL,
      amount DECIMAL(15,2) NOT NULL,
      status VARCHAR(20) DEFAULT 'completed',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await paymentPool.query(`
    CREATE TABLE IF NOT EXISTS transaction_log (
      id INT AUTO_INCREMENT PRIMARY KEY,
      transaction_id VARCHAR(50) NOT NULL,
      phase VARCHAR(20) NOT NULL,
      status VARCHAR(20) NOT NULL,
      details TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_txn (transaction_id)
    )
  `);

  // Coordinator DB
  const coordinatorPool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'root',
    database: 'tpc_coordinator'
  });

  await coordinatorPool.query(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      transaction_id VARCHAR(50) UNIQUE NOT NULL,
      from_account VARCHAR(20) NOT NULL,
      to_account VARCHAR(20) NOT NULL,
      amount DECIMAL(15,2) NOT NULL,
      status VARCHAR(20) DEFAULT 'INITIATED',
      attempt_number INT,
      will_fail BOOLEAN DEFAULT FALSE,
      decision VARCHAR(10),
      phase1_duration INT,
      phase2_duration INT,
      total_duration INT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      completed_at TIMESTAMP NULL
    )
  `);

  console.log('[MySQL] All databases and tables initialized');

  return { accountPool, paymentPool, coordinatorPool };
}

module.exports = { initDatabase };
