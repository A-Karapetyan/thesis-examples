const express = require('express');
const amqp = require('amqplib');

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

let channel;
const notifications = [];

async function connectRabbitMQ() {
  const maxRetries = 10;
  for (let i = 0; i < maxRetries; i++) {
    try {
      const connection = await amqp.connect(process.env.RABBITMQ_URL);
      channel = await connection.createChannel();
      await channel.assertQueue('notification.send', { durable: true });

      channel.consume('notification.send', handleNotification);

      console.log('[Notification Service] Connected to RabbitMQ');
      return;
    } catch (err) {
      console.log(`[Notification Service] RabbitMQ connection attempt ${i + 1}/${maxRetries}...`);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  throw new Error('Failed to connect to RabbitMQ');
}

async function handleNotification(msg) {
  const notification = JSON.parse(msg.content.toString());
  console.log(`[Notification Service] Sending notification:`, notification);

  const record = {
    id: notifications.length + 1,
    sagaId: notification.sagaId,
    type: notification.type,
    message: notification.message,
    recipient: notification.recipient,
    timestamp: new Date().toISOString()
  };

  notifications.push(record);

  // Simulate sending email/SMS
  console.log(`  >> To: ${notification.recipient}`);
  console.log(`  >> Type: ${notification.type}`);
  console.log(`  >> Message: ${notification.message}`);

  channel.ack(msg);
}

app.get('/notifications', (req, res) => {
  res.json(notifications);
});

async function start() {
  await connectRabbitMQ();
  app.listen(process.env.PORT, () => {
    console.log(`[Notification Service] Running on port ${process.env.PORT}`);
  });
}

start().catch(console.error);
