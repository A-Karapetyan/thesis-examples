const SAGA_BASE = 'http://localhost:3000';
const SAGA_ACCOUNTS = 'http://localhost:3000';
const SAGA_NOTIFICATIONS = 'http://localhost:3000';
const TPC_BASE = 'http://localhost:4000';
const TPC_ACCOUNTS = 'http://localhost:4000';

const stats = {
  saga: { latencies: [], successes: 0, total: 0 },
  tpc: { latencies: [], successes: 0, total: 0 }
};

// Load accounts on page load
document.addEventListener('DOMContentLoaded', () => {
  loadAccounts('saga');
  loadAccounts('2pc');
  loadHistory();
});

async function executeTransfer(mode) {
  const fromAccount = document.getElementById('fromAccount').value;
  const toAccount = document.getElementById('toAccount').value;
  const amount = parseFloat(document.getElementById('amount').value);

  if (fromAccount === toAccount) {
    alert('Cannot transfer to the same account!');
    return;
  }

  if (mode === 'saga') {
    await executeSagaTransfer(fromAccount, toAccount, amount);
  } else {
    await executeTpcTransfer(fromAccount, toAccount, amount);
  }
}

async function executeBoth() {
  const fromAccount = document.getElementById('fromAccount').value;
  const toAccount = document.getElementById('toAccount').value;
  const amount = parseFloat(document.getElementById('amount').value);

  if (fromAccount === toAccount) {
    alert('Cannot transfer to the same account!');
    return;
  }

  await Promise.all([
    executeSagaTransfer(fromAccount, toAccount, amount),
    executeTpcTransfer(fromAccount, toAccount, amount)
  ]);
}

async function executeSagaTransfer(fromAccount, toAccount, amount) {
  const statusEl = document.getElementById('sagaStatus');
  const timingEl = document.getElementById('sagaTiming');
  const stepsEl = document.getElementById('sagaSteps');
  const resultEl = document.getElementById('sagaResult');

  setStatus(statusEl, 'running', 'Running...');
  stepsEl.innerHTML = renderSagaSteps('running', 0);
  timingEl.innerHTML = '';
  resultEl.classList.remove('visible');

  const startTime = Date.now();
  stats.saga.total++;

  try {
    const response = await fetch(`${SAGA_BASE}/transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromAccount, toAccount, amount })
    });

    const data = await response.json();
    const elapsed = Date.now() - startTime;

    // Poll for saga completion
    const finalResult = await pollSagaStatus(data.sagaId, startTime);
    const totalTime = Date.now() - startTime;

    stats.saga.latencies.push(totalTime);

    if (finalResult.status === 'COMPLETED') {
      stats.saga.successes++;
      setStatus(statusEl, 'success', 'Completed');
      stepsEl.innerHTML = renderSagaSteps('completed', 4);
    } else if (finalResult.status === 'COMPENSATED' || finalResult.status === 'FAILED') {
      setStatus(statusEl, 'failed', finalResult.status);
      stepsEl.innerHTML = renderSagaStepsFromResult(finalResult);
    } else {
      setStatus(statusEl, 'compensating', finalResult.status);
      stepsEl.innerHTML = renderSagaStepsFromResult(finalResult);
    }

    timingEl.innerHTML = `<span class="time-value">${totalTime}ms</span> <span class="time-label">total time</span>`;
    resultEl.textContent = JSON.stringify(finalResult, null, 2);
    resultEl.classList.add('visible');

  } catch (error) {
    const totalTime = Date.now() - startTime;
    setStatus(statusEl, 'failed', 'Error');
    timingEl.innerHTML = `<span class="time-value">${totalTime}ms</span> <span class="time-label">failed</span>`;
    resultEl.textContent = `Error: ${error.message}\n\nMake sure the Saga services are running:\ncd saga-pattern && docker compose up --build`;
    resultEl.classList.add('visible');
  }

  updateStats();
  setTimeout(() => { loadAccounts('saga'); loadHistory(); }, 1000);
}

async function executeTpcTransfer(fromAccount, toAccount, amount) {
  const statusEl = document.getElementById('tpcStatus');
  const timingEl = document.getElementById('tpcTiming');
  const stepsEl = document.getElementById('tpcSteps');
  const resultEl = document.getElementById('tpcResult');

  setStatus(statusEl, 'running', 'Running...');
  stepsEl.innerHTML = renderTpcSteps('preparing');
  timingEl.innerHTML = '';
  resultEl.classList.remove('visible');

  const startTime = Date.now();
  stats.tpc.total++;

  try {
    const response = await fetch(`${TPC_BASE}/transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromAccount, toAccount, amount })
    });

    const data = await response.json();
    const totalTime = Date.now() - startTime;

    stats.tpc.latencies.push(totalTime);

    if (data.status === 'COMMITTED') {
      stats.tpc.successes++;
      setStatus(statusEl, 'success', 'Committed');
      stepsEl.innerHTML = renderTpcSteps('committed');
    } else if (data.status === 'ABORTED') {
      setStatus(statusEl, 'failed', 'Aborted');
      stepsEl.innerHTML = renderTpcSteps('aborted', data);
    } else {
      setStatus(statusEl, 'failed', data.status);
      stepsEl.innerHTML = renderTpcSteps('failed');
    }

    timingEl.innerHTML = `
      <span class="time-value">${data.timing?.total || totalTime}ms</span> <span class="time-label">total</span>
      &nbsp;&nbsp;
      <span style="font-size:0.8rem; color: var(--text-muted)">
        Phase 1: ${data.timing?.phase1 || '-'}ms | Phase 2: ${data.timing?.phase2 || '-'}ms
      </span>
    `;
    resultEl.textContent = JSON.stringify(data, null, 2);
    resultEl.classList.add('visible');

  } catch (error) {
    const totalTime = Date.now() - startTime;
    setStatus(statusEl, 'failed', 'Error');
    timingEl.innerHTML = `<span class="time-value">${totalTime}ms</span> <span class="time-label">failed</span>`;
    resultEl.textContent = `Error: ${error.message}\n\nMake sure the 2PC services are running:\ncd two-phase-commit && docker compose up --build`;
    resultEl.classList.add('visible');
  }

  updateStats();
  setTimeout(() => { loadAccounts('2pc'); loadHistory(); }, 500);
}

async function pollSagaStatus(sagaId, startTime) {
  const maxWait = 10000;
  const interval = 500;

  while (Date.now() - startTime < maxWait) {
    await new Promise(r => setTimeout(r, interval));

    try {
      const response = await fetch(`${SAGA_BASE}/transfer/${sagaId}`);
      const data = await response.json();

      if (['COMPLETED', 'COMPENSATED', 'FAILED'].includes(data.status)) {
        return data;
      }
    } catch (e) {
      // continue polling
    }
  }

  return { status: 'TIMEOUT', sagaId };
}

function setStatus(el, type, text) {
  el.className = `badge badge-${type}`;
  el.textContent = text;
}

function renderSagaSteps(state, completedCount) {
  const steps = ['Payment Validation', 'Debit Sender', 'Credit Receiver', 'Send Notification'];
  return steps.map((step, i) => {
    let cls = 'step-pending';
    let status = 'pending';
    if (i < completedCount) { cls = 'step-success'; status = 'completed'; }
    else if (i === completedCount && state === 'running') { cls = 'step-running'; status = 'in progress...'; }
    else if (state === 'completed') { cls = 'step-success'; status = 'completed'; }
    return `<div class="step-item ${cls}"><span class="step-name">${step}</span><span class="step-status">${status}</span></div>`;
  }).join('');
}

function renderSagaStepsFromResult(result) {
  if (!result.steps) return '';
  return result.steps.map(step => {
    let cls = 'step-pending';
    if (step.status === 'completed') cls = 'step-success';
    else if (step.status === 'failed') cls = 'step-failed';
    return `<div class="step-item ${cls}"><span class="step-name">${step.name}</span><span class="step-status">${step.status}</span></div>`;
  }).join('');
}

function renderTpcSteps(state, data) {
  const steps = [
    { name: 'Phase 1: Prepare (Vote)', key: 'prepare' },
    { name: 'Decision', key: 'decision' },
    { name: 'Phase 2: Commit/Abort', key: 'commit' }
  ];

  if (state === 'preparing') {
    return steps.map((s, i) => {
      const cls = i === 0 ? 'step-running' : 'step-pending';
      const status = i === 0 ? 'in progress...' : 'waiting';
      return `<div class="step-item ${cls}"><span class="step-name">${s.name}</span><span class="step-status">${status}</span></div>`;
    }).join('');
  }

  if (state === 'committed') {
    return steps.map(s => {
      return `<div class="step-item step-success"><span class="step-name">${s.name}</span><span class="step-status">success</span></div>`;
    }).join('');
  }

  if (state === 'aborted') {
    let reasons = '';
    if (data?.phases?.prepare?.results) {
      const results = data.phases.prepare.results;
      const nos = Object.entries(results).filter(([_, v]) => v.vote === 'NO');
      if (nos.length > 0) {
        reasons = ` (${nos.map(([k, v]) => `${k}: ${v.reason}`).join(', ')})`;
      }
    }
    return `
      <div class="step-item step-success"><span class="step-name">Phase 1: Prepare (Vote)</span><span class="step-status">some voted NO${reasons}</span></div>
      <div class="step-item step-failed"><span class="step-name">Decision: ABORT</span><span class="step-status">not all YES</span></div>
      <div class="step-item step-failed"><span class="step-name">Phase 2: Abort</span><span class="step-status">all resources released</span></div>
    `;
  }

  return '';
}

async function loadAccounts(mode) {
  const containerId = mode === 'saga' ? 'sagaAccounts' : 'tpcAccounts';
  const url = mode === 'saga' ? `${SAGA_ACCOUNTS}/accounts` : `${TPC_ACCOUNTS}/accounts`;
  const container = document.getElementById(containerId);

  try {
    const response = await fetch(url);
    const accounts = await response.json();

    container.innerHTML = `
      <div class="account-row header">
        <span>Account</span>
        <span>Owner</span>
        <span>Balance</span>
      </div>
      ${accounts.map(a => `
        <div class="account-row">
          <span class="acc-number">${a.account_number}</span>
          <span>${a.owner_name}</span>
          <span class="acc-balance">$${parseFloat(a.balance).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
        </div>
      `).join('')}
    `;
  } catch (error) {
    container.innerHTML = `<p style="color: var(--text-muted); font-size: 0.85rem; padding: 1rem 0;">Service unavailable. Start with: <code>docker compose up --build</code></p>`;
  }
}

async function loadHistory() {
  // Saga history
  try {
    const response = await fetch(`${SAGA_BASE}/transfers`);
    const transfers = await response.json();
    const container = document.getElementById('sagaHistory');
    container.innerHTML = transfers.slice(0, 10).map(t => `
      <div class="history-item">
        <span>${t.fromAccount} → ${t.toAccount}</span>
        <span class="hi-amount">$${t.amount}</span>
        <span class="hi-status hi-status-${t.status.toLowerCase()}">${t.status}</span>
      </div>
    `).join('') || '<p style="color: var(--text-muted); font-size: 0.8rem;">No transfers yet</p>';
  } catch (e) {
    document.getElementById('sagaHistory').innerHTML = '<p style="color: var(--text-muted); font-size: 0.8rem;">Service unavailable</p>';
  }

  // 2PC history
  try {
    const response = await fetch(`${TPC_BASE}/transfers`);
    const transfers = await response.json();
    const container = document.getElementById('tpcHistory');
    container.innerHTML = transfers.slice(0, 10).map(t => `
      <div class="history-item">
        <span>${t.fromAccount} → ${t.toAccount}</span>
        <span class="hi-amount">$${t.amount}</span>
        <span class="hi-status hi-status-${t.status.toLowerCase()}">${t.status}</span>
      </div>
    `).join('') || '<p style="color: var(--text-muted); font-size: 0.8rem;">No transfers yet</p>';
  } catch (e) {
    document.getElementById('tpcHistory').innerHTML = '<p style="color: var(--text-muted); font-size: 0.8rem;">Service unavailable</p>';
  }
}

function updateStats() {
  const sagaAvg = stats.saga.latencies.length > 0
    ? Math.round(stats.saga.latencies.reduce((a, b) => a + b, 0) / stats.saga.latencies.length)
    : '-';
  const tpcAvg = stats.tpc.latencies.length > 0
    ? Math.round(stats.tpc.latencies.reduce((a, b) => a + b, 0) / stats.tpc.latencies.length)
    : '-';

  document.getElementById('sagaAvgLatency').textContent = sagaAvg === '-' ? '-' : `${sagaAvg}ms`;
  document.getElementById('tpcAvgLatency').textContent = tpcAvg === '-' ? '-' : `${tpcAvg}ms`;

  document.getElementById('sagaSuccessRate').textContent = stats.saga.total > 0
    ? `${Math.round(stats.saga.successes / stats.saga.total * 100)}%`
    : '-';
  document.getElementById('tpcSuccessRate').textContent = stats.tpc.total > 0
    ? `${Math.round(stats.tpc.successes / stats.tpc.total * 100)}%`
    : '-';
}
