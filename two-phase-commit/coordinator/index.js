const express = require('express');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

const ACCOUNT_SERVICE_URL = process.env.ACCOUNT_SERVICE_URL;
const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL;

// Transaction log
const transactions = new Map();

/**
 * TWO-PHASE COMMIT PROTOCOL
 * 
 * Phase 1 (Prepare/Voting):
 *   Coordinator -> All Participants: "Can you commit?"
 *   Each Participant: Validates, acquires locks, writes redo/undo log
 *   Each Participant -> Coordinator: Votes YES or NO
 * 
 * Phase 2 (Commit/Abort):
 *   If ALL votes = YES:
 *     Coordinator -> All Participants: "COMMIT"
 *   If ANY vote = NO:
 *     Coordinator -> All Participants: "ABORT"
 * 
 * Key characteristics:
 *   - BLOCKING protocol: resources are locked between phases
 *   - Guarantees ACID properties across distributed systems
 *   - Single point of failure at coordinator
 *   - High latency due to synchronous communication
 */

async function httpPost(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return response.json();
}

async function executeTransfer(fromAccount, toAccount, amount) {
  const transactionId = uuidv4();
  const startTime = Date.now();

  const transaction = {
    id: transactionId,
    fromAccount,
    toAccount,
    amount,
    status: 'INITIATED',
    phases: {
      prepare: { started: null, completed: null, results: {} },
      decision: null,
      commit: { started: null, completed: null, results: {} }
    },
    timing: { total: null, phase1: null, phase2: null },
    createdAt: new Date().toISOString()
  };

  transactions.set(transactionId, transaction);

  console.log(`\n[2PC Coordinator] ===== NEW TRANSACTION =====`);
  console.log(`  Transaction ID: ${transactionId}`);
  console.log(`  Transfer: ${amount} USD from ${fromAccount} to ${toAccount}`);
  console.log(`  ==========================================\n`);

  // ==========================================
  // PHASE 1: PREPARE (Voting Phase)
  // ==========================================
  console.log(`[2PC Coordinator] === PHASE 1: PREPARE ===`);
  console.log(`[2PC Coordinator] Sending PREPARE to all participants...`);
  console.log(`[2PC Coordinator] NOTE: Resources are now LOCKED at participants`);

  transaction.status = 'PREPARING';
  transaction.phases.prepare.started = Date.now();

  let prepareResults;
  try {
    // Send prepare requests to ALL participants simultaneously
    prepareResults = await Promise.all([
      httpPost(`${ACCOUNT_SERVICE_URL}/prepare`, {
        transactionId,
        accountNumber: fromAccount,
        operation: 'DEBIT',
        amount
      }),
      httpPost(`${ACCOUNT_SERVICE_URL}/prepare`, {
        transactionId: transactionId + '-credit',
        accountNumber: toAccount,
        operation: 'CREDIT',
        amount
      }),
      httpPost(`${PAYMENT_SERVICE_URL}/prepare`, {
        transactionId,
        fromAccount,
        toAccount,
        amount
      })
    ]);
  } catch (error) {
    console.error(`[2PC Coordinator] PREPARE phase NETWORK ERROR: ${error.message}`);
    transaction.status = 'FAILED';
    transaction.phases.decision = 'ABORT';
    return transaction;
  }

  transaction.phases.prepare.completed = Date.now();
  transaction.phases.prepare.results = {
    accountDebit: prepareResults[0],
    accountCredit: prepareResults[1],
    payment: prepareResults[2]
  };
  transaction.timing.phase1 = transaction.phases.prepare.completed - transaction.phases.prepare.started;

  console.log(`[2PC Coordinator] Prepare results:`);
  console.log(`  - Account (DEBIT):  ${prepareResults[0].vote}`);
  console.log(`  - Account (CREDIT): ${prepareResults[1].vote}`);
  console.log(`  - Payment:          ${prepareResults[2].vote}`);
  console.log(`  Phase 1 duration: ${transaction.timing.phase1}ms`);

  // ==========================================
  // DECISION: Check all votes
  // ==========================================
  const allVotedYes = prepareResults.every(r => r.vote === 'YES');
  transaction.phases.decision = allVotedYes ? 'COMMIT' : 'ABORT';

  console.log(`\n[2PC Coordinator] === DECISION: ${transaction.phases.decision} ===`);

  // ==========================================
  // PHASE 2: COMMIT or ABORT
  // ==========================================
  transaction.phases.commit.started = Date.now();

  if (allVotedYes) {
    // ALL participants voted YES -> COMMIT
    console.log(`[2PC Coordinator] === PHASE 2: COMMIT ===`);
    console.log(`[2PC Coordinator] Sending COMMIT to all participants...`);

    transaction.status = 'COMMITTING';

    try {
      const commitResults = await Promise.all([
        httpPost(`${ACCOUNT_SERVICE_URL}/commit`, { transactionId }),
        httpPost(`${ACCOUNT_SERVICE_URL}/commit`, { transactionId: transactionId + '-credit' }),
        httpPost(`${PAYMENT_SERVICE_URL}/commit`, { transactionId })
      ]);

      transaction.phases.commit.results = {
        accountDebit: commitResults[0],
        accountCredit: commitResults[1],
        payment: commitResults[2]
      };
      transaction.status = 'COMMITTED';

      console.log(`[2PC Coordinator] All participants COMMITTED successfully`);
    } catch (error) {
      console.error(`[2PC Coordinator] COMMIT phase error: ${error.message}`);
      transaction.status = 'COMMIT_FAILED';
    }
  } else {
    // At least one participant voted NO -> ABORT
    console.log(`[2PC Coordinator] === PHASE 2: ABORT ===`);
    console.log(`[2PC Coordinator] Sending ABORT to all participants...`);

    const failedParticipants = prepareResults
      .filter(r => r.vote === 'NO')
      .map(r => `${r.participant}: ${r.reason}`);
    console.log(`  Reason(s): ${failedParticipants.join(', ')}`);

    transaction.status = 'ABORTING';

    try {
      const abortResults = await Promise.all([
        httpPost(`${ACCOUNT_SERVICE_URL}/abort`, { transactionId }),
        httpPost(`${ACCOUNT_SERVICE_URL}/abort`, { transactionId: transactionId + '-credit' }),
        httpPost(`${PAYMENT_SERVICE_URL}/abort`, { transactionId })
      ]);

      transaction.phases.commit.results = {
        accountDebit: abortResults[0],
        accountCredit: abortResults[1],
        payment: abortResults[2]
      };
      transaction.status = 'ABORTED';

      console.log(`[2PC Coordinator] All participants ABORTED. Resources released.`);
    } catch (error) {
      console.error(`[2PC Coordinator] ABORT phase error: ${error.message}`);
      transaction.status = 'ABORT_FAILED';
    }
  }

  transaction.phases.commit.completed = Date.now();
  transaction.timing.phase2 = transaction.phases.commit.completed - transaction.phases.commit.started;
  transaction.timing.total = Date.now() - startTime;

  console.log(`\n[2PC Coordinator] ===== TRANSACTION ${transaction.status} =====`);
  console.log(`  Transaction ID: ${transactionId}`);
  console.log(`  Phase 1 (Prepare): ${transaction.timing.phase1}ms`);
  console.log(`  Phase 2 (${transaction.phases.decision}): ${transaction.timing.phase2}ms`);
  console.log(`  Total time: ${transaction.timing.total}ms`);
  console.log(`  ==============================================\n`);

  return transaction;
}

// API Endpoints
app.post('/transfer', async (req, res) => {
  const { fromAccount, toAccount, amount } = req.body;

  if (!fromAccount || !toAccount || !amount) {
    return res.status(400).json({
      error: 'Missing required fields: fromAccount, toAccount, amount'
    });
  }

  const transaction = await executeTransfer(fromAccount, toAccount, parseFloat(amount));

  const statusCode = transaction.status === 'COMMITTED' ? 200 : 
                     transaction.status === 'ABORTED' ? 409 : 500;

  res.status(statusCode).json(transaction);
});

app.get('/transfer/:transactionId', (req, res) => {
  const transaction = transactions.get(req.params.transactionId);
  if (!transaction) return res.status(404).json({ error: 'Transaction not found' });
  res.json(transaction);
});

app.get('/transfers', (req, res) => {
  const allTransactions = Array.from(transactions.values()).map(t => ({
    id: t.id,
    fromAccount: t.fromAccount,
    toAccount: t.toAccount,
    amount: t.amount,
    status: t.status,
    decision: t.phases.decision,
    timing: t.timing,
    createdAt: t.createdAt
  }));
  res.json(allTransactions);
});

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: '2pc-coordinator',
    totalTransactions: transactions.size,
    committed: Array.from(transactions.values()).filter(t => t.status === 'COMMITTED').length,
    aborted: Array.from(transactions.values()).filter(t => t.status === 'ABORTED').length
  });
});

async function start() {
  app.listen(process.env.PORT, () => {
    console.log(`[2PC Coordinator] Running on port ${process.env.PORT}`);
    console.log(`[2PC Coordinator] POST /transfer - Execute a bank transfer using 2PC`);
    console.log(`[2PC Coordinator] GET /transfer/:id - Check transaction status`);
    console.log(`[2PC Coordinator] GET /transfers - List all transactions`);
    console.log(`[2PC Coordinator] `);
    console.log(`[2PC Coordinator] Participants:`);
    console.log(`  - Account Service: ${ACCOUNT_SERVICE_URL}`);
    console.log(`  - Payment Service: ${PAYMENT_SERVICE_URL}`);
  });
}

start().catch(console.error);
