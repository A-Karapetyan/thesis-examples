const mysql = require('mysql2/promise');

let pool;

async function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '3306'),
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || 'root',
      database: process.env.DB_NAME || 'saga_db',
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0
    });
  }
  return pool;
}

async function initDatabase() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'root'
  });

  // Create separate databases for each service (database-per-service pattern)
  await conn.query('CREATE DATABASE IF NOT EXISTS saga_account_service');
  await conn.query('CREATE DATABASE IF NOT EXISTS saga_payment_service');
  await conn.query('CREATE DATABASE IF NOT EXISTS saga_notification_service');
  await conn.query('CREATE DATABASE IF NOT EXISTS saga_orchestrator');
  await conn.end();

  // Initialize tables for Account Service
  const accountPool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'root',
    database: 'saga_account_service'
  });

  await accountPool.query(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      account_number VARCHAR(20) UNIQUE NOT NULL,
      owner_name VARCHAR(100) NOT NULL,
      balance DECIMAL(15,2) NOT NULL DEFAULT 0.00,
      currency VARCHAR(3) DEFAULT 'USD',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await accountPool.query(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      account_number VARCHAR(20) NOT NULL,
      saga_id VARCHAR(50) NOT NULL,
      type ENUM('DEBIT', 'CREDIT', 'COMPENSATION') NOT NULL,
      amount DECIMAL(15,2) NOT NULL,
      status VARCHAR(20) DEFAULT 'completed',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_saga (saga_id),
      INDEX idx_account (account_number)
    )
  `);

  // Seed accounts
  const [existing] = await accountPool.query('SELECT COUNT(*) as cnt FROM accounts');
  if (existing[0].cnt === 0) {
    await accountPool.query(`
      INSERT INTO accounts (account_number, owner_name, balance) VALUES
        ('ACC-001', 'Alice Johnson', 10000.00),
        ('ACC-002', 'Bob Smith', 5000.00),
        ('ACC-003', 'Charlie Brown', 7500.00)
    `);
  }

  // Initialize tables for Payment Service
  const paymentPool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'root',
    database: 'saga_payment_service'
  });

  await paymentPool.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      saga_id VARCHAR(50) NOT NULL,
      from_account VARCHAR(20) NOT NULL,
      to_account VARCHAR(20) NOT NULL,
      amount DECIMAL(15,2) NOT NULL,
      status VARCHAR(20) DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_saga (saga_id)
    )
  `);

  // Initialize tables for Notification Service
  const notifPool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'root',
    database: 'saga_notification_service'
  });

  await notifPool.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INT AUTO_INCREMENT PRIMARY KEY,
      saga_id VARCHAR(50) NOT NULL,
      type VARCHAR(50) NOT NULL,
      recipient VARCHAR(20) NOT NULL,
      message TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Initialize tables for Orchestrator
  const orchPool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'root',
    database: 'saga_orchestrator'
  });

  await orchPool.query(`
    CREATE TABLE IF NOT EXISTS sagas (
      id INT AUTO_INCREMENT PRIMARY KEY,
      saga_id VARCHAR(50) UNIQUE NOT NULL,
      from_account VARCHAR(20) NOT NULL,
      to_account VARCHAR(20) NOT NULL,
      amount DECIMAL(15,2) NOT NULL,
      status VARCHAR(20) DEFAULT 'STARTED',
      attempt_number INT,
      will_fail BOOLEAN DEFAULT FALSE,
      total_duration INT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      completed_at TIMESTAMP NULL
    )
  `);

  await orchPool.query(`
    CREATE TABLE IF NOT EXISTS saga_events (
      id INT AUTO_INCREMENT PRIMARY KEY,
      saga_id VARCHAR(50) NOT NULL,
      step VARCHAR(30) NOT NULL,
      status VARCHAR(20) NOT NULL,
      duration INT,
      error TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_saga (saga_id)
    )
  `);

  console.log('[MySQL] All databases and tables initialized');

  return { accountPool, paymentPool, notifPool, orchPool };
}

module.exports = { initDatabase, getPool };
