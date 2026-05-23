const express = require('express');
const amqp = require('amqplib');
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

let channel;

// In-memory saga state store (in production, use a database)
const sagas = new Map();

/*
 * SAGA STEPS for Bank Transfer:
 * 
 * 1. PAYMENT_VALIDATION - Validate the payment (fraud check, limits)
 * 2. DEBIT             - Debit sender's account
 * 3. CREDIT            - Credit receiver's account
 * 4. NOTIFICATION      - Send success notification
 *
 * COMPENSATION (reverse order):
 * - If CREDIT fails  -> Compensate DEBIT (refund sender)
 * - If DEBIT fails   -> Compensate PAYMENT (cancel payment record)
 * - If VALIDATION fails -> No compensation needed
 */

const SAGA_STEPS = ['PAYMENT_VALIDATION', 'DEBIT', 'CREDIT', 'NOTIFICATION'];

async function connectRabbitMQ() {
  const maxRetries = 10;
  for (let i = 0; i < maxRetries; i++) {
    try {
      const connection = await amqp.connect(process.env.RABBITMQ_URL);
      channel = await connection.createChannel();

      await channel.assertQueue('saga.events', { durable: true });
      await channel.assertQueue('payment.process', { durable: true });
      await channel.assertQueue('account.debit', { durable: true });
      await channel.assertQueue('account.credit', { durable: true });
      await channel.assertQueue('account.compensate.debit', { durable: true });
      await channel.assertQueue('payment.compensate', { durable: true });
      await channel.assertQueue('notification.send', { durable: true });

      channel.consume('saga.events', handleSagaEvent);

      console.log('[Orchestrator] Connected to RabbitMQ');
      return;
    } catch (err) {
      console.log(`[Orchestrator] RabbitMQ connection attempt ${i + 1}/${maxRetries}...`);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  throw new Error('Failed to connect to RabbitMQ');
}

function createSaga(fromAccount, toAccount, amount) {
  const sagaId = uuidv4();
  const saga = {
    id: sagaId,
    fromAccount,
    toAccount,
    amount,
    currentStep: 0,
    status: 'STARTED',
    steps: SAGA_STEPS.map(name => ({ name, status: 'pending' })),
    compensating: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    events: []
  };
  sagas.set(sagaId, saga);
  return saga;
}

async function executeNextStep(saga) {
  if (saga.compensating) return;

  const currentStep = saga.steps[saga.currentStep];
  if (!currentStep) {
    saga.status = 'COMPLETED';
    saga.updatedAt = new Date().toISOString();
    console.log(`\n[Orchestrator] ✓ SAGA COMPLETED: ${saga.id}`);
    console.log(`  Transfer: ${saga.amount} from ${saga.fromAccount} to ${saga.toAccount}\n`);
    return;
  }

  console.log(`[Orchestrator] Executing step ${saga.currentStep + 1}/${SAGA_STEPS.length}: ${currentStep.name} (Saga: ${saga.id})`);

  switch (currentStep.name) {
    case 'PAYMENT_VALIDATION':
      channel.sendToQueue('payment.process', Buffer.from(JSON.stringify({
        sagaId: saga.id,
        fromAccount: saga.fromAccount,
        toAccount: saga.toAccount,
        amount: saga.amount
      })));
      break;

    case 'DEBIT':
      channel.sendToQueue('account.debit', Buffer.from(JSON.stringify({
        sagaId: saga.id,
        fromAccount: saga.fromAccount,
        amount: saga.amount
      })));
      break;

    case 'CREDIT':
      channel.sendToQueue('account.credit', Buffer.from(JSON.stringify({
        sagaId: saga.id,
        toAccount: saga.toAccount,
        amount: saga.amount
      })));
      break;

    case 'NOTIFICATION':
      channel.sendToQueue('notification.send', Buffer.from(JSON.stringify({
        sagaId: saga.id,
        type: 'TRANSFER_SUCCESS',
        recipient: saga.fromAccount,
        message: `Transfer of ${saga.amount} USD to ${saga.toAccount} completed successfully`
      })));
      // Notification is fire-and-forget, mark as success immediately
      currentStep.status = 'completed';
      saga.status = 'COMPLETED';
      saga.updatedAt = new Date().toISOString();
      console.log(`\n[Orchestrator] ===== SAGA COMPLETED SUCCESSFULLY =====`);
      console.log(`  Saga ID: ${saga.id}`);
      console.log(`  Transfer: ${saga.amount} USD`);
      console.log(`  From: ${saga.fromAccount}`);
      console.log(`  To: ${saga.toAccount}`);
      console.log(`  Duration: ${Date.now() - new Date(saga.createdAt).getTime()}ms`);
      console.log(`  =============================================\n`);
      break;
  }
}

async function startCompensation(saga, failedStep) {
  saga.compensating = true;
  saga.status = 'COMPENSATING';
  saga.updatedAt = new Date().toISOString();

  console.log(`\n[Orchestrator] !! STARTING COMPENSATION for Saga: ${saga.id}`);
  console.log(`  Failed at step: ${failedStep}`);

  const completedSteps = saga.steps
    .slice(0, saga.currentStep)
    .filter(s => s.status === 'completed')
    .reverse();

  for (const step of completedSteps) {
    console.log(`[Orchestrator] Compensating step: ${step.name}`);

    switch (step.name) {
      case 'DEBIT':
        channel.sendToQueue('account.compensate.debit', Buffer.from(JSON.stringify({
          sagaId: saga.id,
          fromAccount: saga.fromAccount,
          amount: saga.amount
        })));
        break;

      case 'PAYMENT_VALIDATION':
        channel.sendToQueue('payment.compensate', Buffer.from(JSON.stringify({
          sagaId: saga.id
        })));
        break;
    }
  }

  if (completedSteps.length === 0) {
    saga.status = 'FAILED';
    saga.updatedAt = new Date().toISOString();
    console.log(`[Orchestrator] No steps to compensate. Saga FAILED.\n`);
  }
}

async function handleSagaEvent(msg) {
  const event = JSON.parse(msg.content.toString());
  const saga = sagas.get(event.sagaId);

  if (!saga) {
    channel.ack(msg);
    return;
  }

  saga.events.push({ ...event, timestamp: new Date().toISOString() });
  saga.updatedAt = new Date().toISOString();

  if (event.status === 'SUCCESS') {
    if (event.step.startsWith('COMPENSATE_')) {
      const allCompensated = saga.steps
        .filter(s => s.status === 'completed')
        .every(s => {
          return saga.events.some(e => 
            e.step === `COMPENSATE_${s.name}` && e.status === 'SUCCESS'
          );
        });

      if (allCompensated || saga.events.filter(e => e.step.startsWith('COMPENSATE_') && e.status === 'SUCCESS').length >= saga.currentStep) {
        saga.status = 'COMPENSATED';
        saga.updatedAt = new Date().toISOString();
        console.log(`[Orchestrator] ===== SAGA COMPENSATED =====`);
        console.log(`  Saga ID: ${saga.id}`);
        console.log(`  All compensations complete. Transaction rolled back.\n`);
      }
    } else {
      saga.steps[saga.currentStep].status = 'completed';
      saga.currentStep++;
      executeNextStep(saga);
    }
  } else if (event.status === 'FAILED') {
    saga.steps[saga.currentStep].status = 'failed';
    startCompensation(saga, event.step);
  }

  channel.ack(msg);
}

// API Endpoints
app.post('/transfer', async (req, res) => {
  const { fromAccount, toAccount, amount } = req.body;

  if (!fromAccount || !toAccount || !amount) {
    return res.status(400).json({ 
      error: 'Missing required fields: fromAccount, toAccount, amount' 
    });
  }

  const saga = createSaga(fromAccount, toAccount, parseFloat(amount));
  
  console.log(`\n[Orchestrator] ===== NEW SAGA STARTED =====`);
  console.log(`  Saga ID: ${saga.id}`);
  console.log(`  Transfer: ${amount} USD from ${fromAccount} to ${toAccount}`);
  console.log(`  Steps: ${SAGA_STEPS.join(' -> ')}`);
  console.log(`  ========================================\n`);

  executeNextStep(saga);

  res.status(202).json({
    sagaId: saga.id,
    status: saga.status,
    message: 'Transfer saga initiated. Track status via GET /transfer/:sagaId'
  });
});

app.get('/transfer/:sagaId', (req, res) => {
  const saga = sagas.get(req.params.sagaId);
  if (!saga) return res.status(404).json({ error: 'Saga not found' });
  res.json(saga);
});

app.get('/transfers', (req, res) => {
  const allSagas = Array.from(sagas.values()).map(s => ({
    id: s.id,
    fromAccount: s.fromAccount,
    toAccount: s.toAccount,
    amount: s.amount,
    status: s.status,
    currentStep: s.currentStep,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt
  }));
  res.json(allSagas);
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'saga-orchestrator', activeSagas: sagas.size });
});

async function start() {
  await connectRabbitMQ();
  app.listen(process.env.PORT, () => {
    console.log(`[Orchestrator] Saga Orchestrator running on port ${process.env.PORT}`);
    console.log(`[Orchestrator] POST /transfer - Initiate a bank transfer`);
    console.log(`[Orchestrator] GET /transfer/:sagaId - Check transfer status`);
    console.log(`[Orchestrator] GET /transfers - List all transfers`);
  });
}

start().catch(console.error);
