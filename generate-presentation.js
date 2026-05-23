const pptxgen = require('pptxgenjs');
const fs = require('fs');

const pptx = new pptxgen();

// Sections defined via slide options

// Theme colors
const DARK = '1E293B';
const PRIMARY = '6366F1';
const SECONDARY = 'F59E0B';
const SUCCESS = '10B981';
const ERROR = 'EF4444';
const TEXT = '334155';
const LIGHT_BG = 'F8FAFC';
const WHITE = 'FFFFFF';

// Helper to add consistent footer
function addFooter(slide, num, total) {
  slide.addText(`Ashot Karapetyan | European University of Armenia | 2026`, {
    x: 0.5, y: '92%', w: '80%', h: 0.3,
    fontSize: 8, color: '94A3B8', fontFace: 'Segoe UI'
  });
  slide.addText(`${num}/${total}`, {
    x: '88%', y: '92%', w: '10%', h: 0.3,
    fontSize: 8, color: '94A3B8', fontFace: 'Segoe UI', align: 'right'
  });
}

const TOTAL_SLIDES = 15;

// ============================================================
// SLIDE 1: Title
// ============================================================
let slide = pptx.addSlide({});
slide.background = { color: DARK };
slide.addText('Development of Data Management\nStrategies in Microservice Systems', {
  x: 0.8, y: 1.5, w: 8.5, h: 2,
  fontSize: 28, color: WHITE, fontFace: 'Segoe UI', bold: true, align: 'center', lineSpacingMultiple: 1.3
});
slide.addText('Միկրոսdelays համakarg delays delays delays կaravel delays delays', {
  x: 0.8, y: 3.4, w: 8.5, h: 0.5,
  fontSize: 12, color: '94A3B8', fontFace: 'Segoe UI', align: 'center'
});
slide.addText("Master's Thesis Presentation", {
  x: 0.8, y: 4.2, w: 8.5, h: 0.4,
  fontSize: 14, color: PRIMARY, fontFace: 'Segoe UI', align: 'center'
});
slide.addText('Ashot Karapetyan\nSupervisor: Ph.D, Assoc. Prof. Tigran Shahinyan\nEuropean University of Armenia | 2026', {
  x: 0.8, y: 5.2, w: 8.5, h: 1.2,
  fontSize: 12, color: '94A3B8', fontFace: 'Segoe UI', align: 'center', lineSpacingMultiple: 1.5
});

// ============================================================
// SLIDE 2: Problem Statement
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: WHITE };
addFooter(slide, 2, TOTAL_SLIDES);
slide.addText('Problem Statement', {
  x: 0.5, y: 0.3, w: 9, h: 0.7,
  fontSize: 24, color: DARK, fontFace: 'Segoe UI', bold: true
});
slide.addText('In microservice architectures, each service owns its own database.\nThis creates fundamental challenges:', {
  x: 0.5, y: 1.1, w: 9, h: 0.7,
  fontSize: 14, color: TEXT, fontFace: 'Segoe UI', lineSpacingMultiple: 1.4
});
const problems = [
  'How to maintain data consistency across multiple services?',
  'How to handle distributed transactions without global locks?',
  'How to recover from partial failures in a multi-step process?',
  'How to balance between consistency, availability, and performance?'
];
problems.forEach((p, i) => {
  slide.addText(`${i + 1}.  ${p}`, {
    x: 0.8, y: 2.0 + i * 0.6, w: 8.5, h: 0.5,
    fontSize: 13, color: TEXT, fontFace: 'Segoe UI'
  });
});
slide.addShape(pptx.ShapeType.rect, {
  x: 0.5, y: 4.6, w: 9, h: 1.2, fill: { color: 'EEF2FF' }, line: { color: PRIMARY, width: 1 }, rectRadius: 0.05
});
slide.addText('CAP Theorem: In distributed systems, you cannot simultaneously guarantee\nConsistency, Availability, and Partition Tolerance', {
  x: 0.7, y: 4.7, w: 8.6, h: 1, fontSize: 12, color: PRIMARY, fontFace: 'Segoe UI', align: 'center', lineSpacingMultiple: 1.4
});

// ============================================================
// SLIDE 3: Research Objectives
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: WHITE };
addFooter(slide, 3, TOTAL_SLIDES);
slide.addText('Research Objectives', {
  x: 0.5, y: 0.3, w: 9, h: 0.7,
  fontSize: 24, color: DARK, fontFace: 'Segoe UI', bold: true
});
const objectives = [
  'Study data decentralization principles in microservice architecture',
  'Analyze the impact of CAP theorem on system design',
  'Investigate distributed transaction management approaches (Saga, 2PC)',
  'Evaluate CQRS and Event Sourcing for optimal data access',
  'Analyze Transactional Outbox and CDC methods',
  'Implement and compare strategies in a practical test system'
];
objectives.forEach((o, i) => {
  slide.addText(`●  ${o}`, {
    x: 0.7, y: 1.2 + i * 0.65, w: 8.8, h: 0.55,
    fontSize: 13, color: TEXT, fontFace: 'Segoe UI'
  });
});

// ============================================================
// SLIDE 4: Monolith vs Microservices
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: WHITE };
addFooter(slide, 4, TOTAL_SLIDES);
slide.addText('Monolith vs Microservices: Data Management', {
  x: 0.5, y: 0.3, w: 9, h: 0.7,
  fontSize: 22, color: DARK, fontFace: 'Segoe UI', bold: true
});

// Monolith side
slide.addShape(pptx.ShapeType.rect, { x: 0.5, y: 1.2, w: 4, h: 4.2, fill: { color: 'FEE2E2' }, rectRadius: 0.05 });
slide.addText('Monolith', { x: 0.5, y: 1.3, w: 4, h: 0.5, fontSize: 14, color: ERROR, fontFace: 'Segoe UI', bold: true, align: 'center' });
slide.addText('● Single shared database\n● ACID transactions\n● Simple consistency\n● Tight coupling\n● Limited scalability\n● Single point of failure', {
  x: 0.8, y: 1.9, w: 3.5, h: 3.2, fontSize: 12, color: TEXT, fontFace: 'Segoe UI', lineSpacingMultiple: 1.6
});

// Microservices side
slide.addShape(pptx.ShapeType.rect, { x: 5.5, y: 1.2, w: 4, h: 4.2, fill: { color: 'D1FAE5' }, rectRadius: 0.05 });
slide.addText('Microservices', { x: 5.5, y: 1.3, w: 4, h: 0.5, fontSize: 14, color: SUCCESS, fontFace: 'Segoe UI', bold: true, align: 'center' });
slide.addText('● Database-per-service\n● Eventual consistency\n● Complex transactions\n● Loose coupling\n● High scalability\n● Fault tolerance', {
  x: 5.8, y: 1.9, w: 3.5, h: 3.2, fontSize: 12, color: TEXT, fontFace: 'Segoe UI', lineSpacingMultiple: 1.6
});

// Arrow
slide.addText('→', { x: 4.5, y: 2.8, w: 1, h: 1, fontSize: 36, color: DARK, align: 'center' });

// ============================================================
// SLIDE 5: Two-Phase Commit (2PC) Explained
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: WHITE };
addFooter(slide, 5, TOTAL_SLIDES);
slide.addText('Two-Phase Commit (2PC)', {
  x: 0.5, y: 0.3, w: 9, h: 0.7,
  fontSize: 24, color: SECONDARY, fontFace: 'Segoe UI', bold: true
});
slide.addText('A synchronous, blocking protocol that guarantees ACID properties across distributed services.', {
  x: 0.5, y: 1.0, w: 9, h: 0.5, fontSize: 12, color: TEXT, fontFace: 'Segoe UI'
});

// Phase 1
slide.addShape(pptx.ShapeType.rect, { x: 0.5, y: 1.7, w: 4.2, h: 2.8, fill: { color: 'FFFBEB' }, line: { color: SECONDARY, width: 1 }, rectRadius: 0.05 });
slide.addText('Phase 1: PREPARE (Voting)', { x: 0.7, y: 1.8, w: 4, h: 0.5, fontSize: 12, color: SECONDARY, fontFace: 'Segoe UI', bold: true });
slide.addText('1. Coordinator sends PREPARE\n2. Each participant validates\n3. Resources are LOCKED\n4. Participants vote YES/NO\n5. All votes collected', {
  x: 0.8, y: 2.3, w: 3.8, h: 2, fontSize: 11, color: TEXT, fontFace: 'Segoe UI', lineSpacingMultiple: 1.5
});

// Phase 2
slide.addShape(pptx.ShapeType.rect, { x: 5.3, y: 1.7, w: 4.2, h: 2.8, fill: { color: 'FFFBEB' }, line: { color: SECONDARY, width: 1 }, rectRadius: 0.05 });
slide.addText('Phase 2: COMMIT / ABORT', { x: 5.5, y: 1.8, w: 4, h: 0.5, fontSize: 12, color: SECONDARY, fontFace: 'Segoe UI', bold: true });
slide.addText('If ALL voted YES → COMMIT\n  • Apply changes\n  • Release locks\n\nIf ANY voted NO → ABORT\n  • Discard changes\n  • Release locks', {
  x: 5.6, y: 2.3, w: 3.8, h: 2, fontSize: 11, color: TEXT, fontFace: 'Segoe UI', lineSpacingMultiple: 1.4
});

slide.addText('Key: Resources remain LOCKED between Phase 1 and Phase 2 → blocking!', {
  x: 0.5, y: 4.8, w: 9, h: 0.5, fontSize: 11, color: ERROR, fontFace: 'Segoe UI', bold: true, align: 'center'
});

// ============================================================
// SLIDE 6: Saga Pattern Explained
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: WHITE };
addFooter(slide, 6, TOTAL_SLIDES);
slide.addText('Saga Pattern (Orchestration)', {
  x: 0.5, y: 0.3, w: 9, h: 0.7,
  fontSize: 24, color: PRIMARY, fontFace: 'Segoe UI', bold: true
});
slide.addText('An asynchronous, non-blocking approach using compensating transactions for rollback.', {
  x: 0.5, y: 1.0, w: 9, h: 0.5, fontSize: 12, color: TEXT, fontFace: 'Segoe UI'
});

// Forward flow
slide.addShape(pptx.ShapeType.rect, { x: 0.5, y: 1.7, w: 4.2, h: 2.5, fill: { color: 'EEF2FF' }, line: { color: PRIMARY, width: 1 }, rectRadius: 0.05 });
slide.addText('Forward Execution', { x: 0.7, y: 1.8, w: 4, h: 0.5, fontSize: 12, color: PRIMARY, fontFace: 'Segoe UI', bold: true });
slide.addText('Step 1: Validate Payment  ✓\nStep 2: Debit Sender      ✓\nStep 3: Credit Receiver   ✓\nStep 4: Send Notification ✓', {
  x: 0.8, y: 2.3, w: 3.8, h: 2, fontSize: 11, color: TEXT, fontFace: 'Cascadia Code', lineSpacingMultiple: 1.6
});

// Compensation flow
slide.addShape(pptx.ShapeType.rect, { x: 5.3, y: 1.7, w: 4.2, h: 2.5, fill: { color: 'FEF3C7' }, line: { color: SECONDARY, width: 1 }, rectRadius: 0.05 });
slide.addText('Compensation (on failure)', { x: 5.5, y: 1.8, w: 4, h: 0.5, fontSize: 12, color: SECONDARY, fontFace: 'Segoe UI', bold: true });
slide.addText('Step 3 FAILS → trigger compensation:\n  ↩ Compensate Step 2: Refund\n  ↩ Compensate Step 1: Cancel\n\nResult: Saga COMPENSATED', {
  x: 5.6, y: 2.3, w: 3.8, h: 2, fontSize: 11, color: TEXT, fontFace: 'Cascadia Code', lineSpacingMultiple: 1.5
});

slide.addText('Key: No locks held! Each step commits independently → high throughput', {
  x: 0.5, y: 4.5, w: 9, h: 0.5, fontSize: 11, color: SUCCESS, fontFace: 'Segoe UI', bold: true, align: 'center'
});

// ============================================================
// SLIDE 7: System Architecture
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: WHITE };
addFooter(slide, 7, TOTAL_SLIDES);
slide.addText('Practical System Architecture', {
  x: 0.5, y: 0.3, w: 9, h: 0.7,
  fontSize: 24, color: DARK, fontFace: 'Segoe UI', bold: true
});
slide.addText('Bank Transfer System implemented with both patterns for comparison', {
  x: 0.5, y: 0.9, w: 9, h: 0.4, fontSize: 12, color: TEXT, fontFace: 'Segoe UI'
});

// Services table
const archRows = [
  ['Service', 'Responsibility', 'Database'],
  ['Account Service', 'Manages balances, debit/credit', 'Own DB (per-service)'],
  ['Payment Service', 'Validates transfers, fraud checks', 'Own DB (per-service)'],
  ['Notification Service', 'Sends success/failure alerts', 'In-memory store'],
  ['Orchestrator / Coordinator', 'Manages distributed transaction', 'Saga state / Txn log'],
  ['UI Dashboard', 'Visual comparison interface', 'N/A']
];
slide.addTable(archRows, {
  x: 0.5, y: 1.5, w: 9, h: 3.5,
  fontSize: 11, fontFace: 'Segoe UI',
  border: { type: 'solid', pt: 0.5, color: 'E2E8F0' },
  colW: [2.5, 3.5, 3],
  rowH: [0.45, 0.55, 0.55, 0.55, 0.55, 0.55],
  autoPage: false,
  headerRow: true,
  color: TEXT,
  headerRowColor: WHITE,
  headerRowFill: DARK
});

slide.addText('Technology: Node.js + Express | Communication: HTTP (2PC sync) vs Message-based (Saga async)', {
  x: 0.5, y: 5.2, w: 9, h: 0.4, fontSize: 10, color: '64748B', fontFace: 'Segoe UI', align: 'center'
});

// ============================================================
// SLIDE 8: Demo - Saga Success Flow
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: WHITE };
addFooter(slide, 8, TOTAL_SLIDES);
slide.addText('Demo: Saga — Successful Transfer', {
  x: 0.5, y: 0.3, w: 9, h: 0.7,
  fontSize: 22, color: PRIMARY, fontFace: 'Segoe UI', bold: true
});

slide.addText('POST /transfer { from: ACC-001, to: ACC-002, amount: 500 }', {
  x: 0.5, y: 1.1, w: 9, h: 0.4, fontSize: 11, color: TEXT, fontFace: 'Cascadia Code'
});

const sagaSuccessSteps = [
  ['Step', 'Action', 'Result', 'Lock?'],
  ['1', 'Payment Validation (fraud check, limits)', '✓ Approved', 'No'],
  ['2', 'Debit ACC-001 ($500)', '✓ Balance: $9,500', 'No'],
  ['3', 'Credit ACC-002 ($500)', '✓ Balance: $5,500', 'No'],
  ['4', 'Send notification to ACC-001', '✓ Sent', 'No']
];
slide.addTable(sagaSuccessSteps, {
  x: 0.5, y: 1.7, w: 9, h: 2.8,
  fontSize: 11, fontFace: 'Segoe UI',
  border: { type: 'solid', pt: 0.5, color: 'E2E8F0' },
  colW: [0.7, 4, 2.5, 1.8],
  headerRow: true, color: TEXT, headerRowColor: WHITE, headerRowFill: PRIMARY
});

slide.addShape(pptx.ShapeType.rect, { x: 0.5, y: 4.7, w: 9, h: 0.8, fill: { color: 'D1FAE5' }, rectRadius: 0.05 });
slide.addText('Result: SAGA COMPLETED — No resources were locked during execution!', {
  x: 0.7, y: 4.8, w: 8.6, h: 0.6, fontSize: 13, color: '065F46', fontFace: 'Segoe UI', bold: true, align: 'center'
});

// ============================================================
// SLIDE 9: Demo - Saga Failure + Compensation
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: WHITE };
addFooter(slide, 9, TOTAL_SLIDES);
slide.addText('Demo: Saga — Failure & Compensation', {
  x: 0.5, y: 0.3, w: 9, h: 0.7,
  fontSize: 22, color: ERROR, fontFace: 'Segoe UI', bold: true
});

slide.addText('Every 3rd attempt: Credit service fails → triggers compensation chain', {
  x: 0.5, y: 1.0, w: 9, h: 0.4, fontSize: 12, color: TEXT, fontFace: 'Segoe UI'
});

const sagaFailSteps = [
  ['Step', 'Action', 'Result'],
  ['1', 'Payment Validation', '✓ Approved'],
  ['2', 'Debit ACC-001 ($500)', '✓ Balance reduced to $9,500'],
  ['3', 'Credit ACC-002 ($500)', '✗ FAILED — Service unavailable'],
  ['↩ Comp 2', 'Refund $500 to ACC-001', '✓ Balance restored to $10,000'],
  ['↩ Comp 1', 'Cancel payment record', '✓ Payment cancelled']
];
slide.addTable(sagaFailSteps, {
  x: 0.5, y: 1.6, w: 9, h: 3,
  fontSize: 11, fontFace: 'Segoe UI',
  border: { type: 'solid', pt: 0.5, color: 'E2E8F0' },
  colW: [1.2, 3.5, 4.3],
  headerRow: true, color: TEXT, headerRowColor: WHITE, headerRowFill: DARK
});

slide.addShape(pptx.ShapeType.rect, { x: 0.5, y: 4.8, w: 9, h: 0.8, fill: { color: 'FEF3C7' }, rectRadius: 0.05 });
slide.addText('Result: SAGA COMPENSATED — All changes semantically rolled back\n(eventual consistency achieved through compensation)', {
  x: 0.7, y: 4.8, w: 8.6, h: 0.8, fontSize: 11, color: '92400E', fontFace: 'Segoe UI', bold: true, align: 'center', lineSpacingMultiple: 1.3
});

// ============================================================
// SLIDE 10: Demo - 2PC Success Flow
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: WHITE };
addFooter(slide, 10, TOTAL_SLIDES);
slide.addText('Demo: 2PC — Successful Transfer', {
  x: 0.5, y: 0.3, w: 9, h: 0.7,
  fontSize: 22, color: SECONDARY, fontFace: 'Segoe UI', bold: true
});

const tpcSuccessSteps = [
  ['Phase', 'Participant', 'Action', 'Lock State'],
  ['PREPARE', 'Account (DEBIT)', 'Validate + LOCK ACC-001', '🔒 Locked'],
  ['PREPARE', 'Account (CREDIT)', 'Validate + LOCK ACC-002', '🔒 Locked'],
  ['PREPARE', 'Payment Service', 'Validate rules', '🔒 Waiting'],
  ['DECISION', 'Coordinator', 'All YES → COMMIT', '🔒 Still locked!'],
  ['COMMIT', 'All Participants', 'Apply changes + UNLOCK', '🔓 Released']
];
slide.addTable(tpcSuccessSteps, {
  x: 0.3, y: 1.2, w: 9.4, h: 3,
  fontSize: 11, fontFace: 'Segoe UI',
  border: { type: 'solid', pt: 0.5, color: 'E2E8F0' },
  colW: [1.3, 2.3, 3, 2.8],
  headerRow: true, color: TEXT, headerRowColor: WHITE, headerRowFill: SECONDARY
});

slide.addShape(pptx.ShapeType.rect, { x: 0.5, y: 4.5, w: 9, h: 1, fill: { color: 'FEE2E2' }, rectRadius: 0.05 });
slide.addText('Key difference: Resources were LOCKED for the entire transaction duration!\nOther transactions on ACC-001 and ACC-002 would be BLOCKED during this time.', {
  x: 0.7, y: 4.6, w: 8.6, h: 0.9, fontSize: 11, color: '991B1B', fontFace: 'Segoe UI', align: 'center', lineSpacingMultiple: 1.4
});

// ============================================================
// SLIDE 11: Demo - 2PC Failure (Abort)
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: WHITE };
addFooter(slide, 11, TOTAL_SLIDES);
slide.addText('Demo: 2PC — Failure & Global Abort', {
  x: 0.5, y: 0.3, w: 9, h: 0.7,
  fontSize: 22, color: ERROR, fontFace: 'Segoe UI', bold: true
});

slide.addText('Every 3rd attempt: Credit participant votes NO → entire transaction aborted', {
  x: 0.5, y: 1.0, w: 9, h: 0.4, fontSize: 12, color: TEXT, fontFace: 'Segoe UI'
});

const tpcFailSteps = [
  ['Phase', 'Participant', 'Vote/Action'],
  ['PREPARE', 'Account DEBIT', 'YES (locked ACC-001)'],
  ['PREPARE', 'Account CREDIT', 'NO — Service unavailable'],
  ['PREPARE', 'Payment', 'YES'],
  ['DECISION', 'Coordinator', 'NOT all YES → ABORT'],
  ['ABORT', 'All Participants', 'Release all locks, discard everything']
];
slide.addTable(tpcFailSteps, {
  x: 0.5, y: 1.6, w: 9, h: 2.8,
  fontSize: 11, fontFace: 'Segoe UI',
  border: { type: 'solid', pt: 0.5, color: 'E2E8F0' },
  colW: [1.3, 2.7, 5],
  headerRow: true, color: TEXT, headerRowColor: WHITE, headerRowFill: DARK
});

slide.addShape(pptx.ShapeType.rect, { x: 0.5, y: 4.6, w: 9, h: 0.8, fill: { color: 'FEE2E2' }, rectRadius: 0.05 });
slide.addText('Result: TRANSACTION ABORTED — Nothing was ever partially committed\n(Strong consistency: all-or-nothing guarantee)', {
  x: 0.7, y: 4.7, w: 8.6, h: 0.7, fontSize: 11, color: '991B1B', fontFace: 'Segoe UI', bold: true, align: 'center', lineSpacingMultiple: 1.3
});

// ============================================================
// SLIDE 12: Performance Comparison
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: WHITE };
addFooter(slide, 12, TOTAL_SLIDES);
slide.addText('Performance Comparison', {
  x: 0.5, y: 0.3, w: 9, h: 0.7,
  fontSize: 24, color: DARK, fontFace: 'Segoe UI', bold: true
});

const compRows = [
  ['Metric', 'Saga Pattern', '2PC', 'Difference'],
  ['Avg Latency', '~170 ms', '~420 ms', 'Saga 60% faster'],
  ['Throughput', '~1450 req/s', '~850 req/s', 'Saga 70% higher'],
  ['Resource Locking', 'None', 'Entire txn duration', 'Saga: lock-free'],
  ['Consistency', 'Eventual', 'Strong (ACID)', '2PC stricter'],
  ['Failure Recovery', 'Compensation', 'Global Abort', 'Different approaches'],
  ['Scalability', 'High', 'Limited', 'Saga scales better'],
  ['DB CPU Load', 'Normal', 'High (locks)', 'Saga ~25% lower']
];
slide.addTable(compRows, {
  x: 0.3, y: 1.1, w: 9.4, h: 4.2,
  fontSize: 11, fontFace: 'Segoe UI',
  border: { type: 'solid', pt: 0.5, color: 'E2E8F0' },
  colW: [2.2, 2.3, 2.5, 2.4],
  headerRow: true, color: TEXT, headerRowColor: WHITE, headerRowFill: DARK,
  rowH: [0.45, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]
});

// ============================================================
// SLIDE 13: When to Use Which
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: WHITE };
addFooter(slide, 13, TOTAL_SLIDES);
slide.addText('When to Use Which Pattern?', {
  x: 0.5, y: 0.3, w: 9, h: 0.7,
  fontSize: 24, color: DARK, fontFace: 'Segoe UI', bold: true
});

// Saga box
slide.addShape(pptx.ShapeType.rect, { x: 0.5, y: 1.1, w: 4.2, h: 4.2, fill: { color: 'EEF2FF' }, line: { color: PRIMARY, width: 1.5 }, rectRadius: 0.05 });
slide.addText('Use Saga When:', { x: 0.7, y: 1.2, w: 4, h: 0.5, fontSize: 13, color: PRIMARY, fontFace: 'Segoe UI', bold: true });
slide.addText('✓ High throughput required\n✓ Long-running transactions\n✓ Services geographically distributed\n✓ Eventual consistency acceptable\n✓ High availability critical\n✓ E-commerce, order processing\n✓ Payment orchestration', {
  x: 0.8, y: 1.7, w: 3.8, h: 3.5, fontSize: 11, color: TEXT, fontFace: 'Segoe UI', lineSpacingMultiple: 1.5
});

// 2PC box
slide.addShape(pptx.ShapeType.rect, { x: 5.3, y: 1.1, w: 4.2, h: 4.2, fill: { color: 'FFFBEB' }, line: { color: SECONDARY, width: 1.5 }, rectRadius: 0.05 });
slide.addText('Use 2PC When:', { x: 5.5, y: 1.2, w: 4, h: 0.5, fontSize: 13, color: SECONDARY, fontFace: 'Segoe UI', bold: true });
slide.addText('✓ Strong ACID mandatory\n✓ Short-lived transactions (ms)\n✓ Reliable low-latency network\n✓ Regulatory compliance needed\n✓ Limited system scale\n✓ Banking core ledgers\n✓ Stock trading settlement', {
  x: 5.6, y: 1.7, w: 3.8, h: 3.5, fontSize: 11, color: TEXT, fontFace: 'Segoe UI', lineSpacingMultiple: 1.5
});

// ============================================================
// SLIDE 14: Key Findings
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: WHITE };
addFooter(slide, 14, TOTAL_SLIDES);
slide.addText('Key Research Findings', {
  x: 0.5, y: 0.3, w: 9, h: 0.7,
  fontSize: 24, color: DARK, fontFace: 'Segoe UI', bold: true
});

const findings = [
  ['1', 'Saga increases throughput by 60–70% compared to 2PC by eliminating global locks'],
  ['2', 'CQRS model improves read query performance 3–4x through read/write separation'],
  ['3', 'CDC reduces database CPU load by ~25% compared to polling mechanisms'],
  ['4', 'No single pattern is sufficient — effective systems use complementary strategies'],
  ['5', 'Eventual consistency (150–300ms window) is acceptable for most business scenarios'],
  ['6', 'Compensating transactions require careful design but enable superior scalability']
];

findings.forEach((f, i) => {
  slide.addShape(pptx.ShapeType.rect, {
    x: 0.5, y: 1.1 + i * 0.75, w: 0.4, h: 0.4, fill: { color: PRIMARY }, rectRadius: 0.2
  });
  slide.addText(f[0], {
    x: 0.5, y: 1.1 + i * 0.75, w: 0.4, h: 0.4, fontSize: 10, color: WHITE, fontFace: 'Segoe UI', bold: true, align: 'center', valign: 'middle'
  });
  slide.addText(f[1], {
    x: 1.1, y: 1.1 + i * 0.75, w: 8.5, h: 0.5, fontSize: 12, color: TEXT, fontFace: 'Segoe UI', valign: 'middle'
  });
});

// ============================================================
// SLIDE 15: Conclusion & Thank You
// ============================================================
slide = pptx.addSlide({});
slide.background = { color: DARK };
addFooter(slide, 15, TOTAL_SLIDES);
slide.addText('Conclusion', {
  x: 0.5, y: 0.8, w: 9, h: 0.7,
  fontSize: 26, color: WHITE, fontFace: 'Segoe UI', bold: true, align: 'center'
});

slide.addText('Effective data management in microservice systems requires\na combination of complementary strategies:', {
  x: 0.5, y: 1.7, w: 9, h: 0.8,
  fontSize: 14, color: '94A3B8', fontFace: 'Segoe UI', align: 'center', lineSpacingMultiple: 1.4
});

slide.addText('Saga + CQRS + Event Sourcing + Outbox + CDC', {
  x: 0.5, y: 2.7, w: 9, h: 0.6,
  fontSize: 18, color: PRIMARY, fontFace: 'Segoe UI', bold: true, align: 'center'
});

slide.addText('Together they achieve:', {
  x: 0.5, y: 3.5, w: 9, h: 0.4,
  fontSize: 12, color: '94A3B8', fontFace: 'Segoe UI', align: 'center'
});

slide.addText('High Performance  •  Scalability  •  Fault Tolerance\nAcceptable Eventual Consistency', {
  x: 0.5, y: 3.9, w: 9, h: 0.8,
  fontSize: 16, color: SUCCESS, fontFace: 'Segoe UI', bold: true, align: 'center', lineSpacingMultiple: 1.5
});

slide.addText('Thank You!', {
  x: 0.5, y: 5.0, w: 9, h: 0.6,
  fontSize: 22, color: WHITE, fontFace: 'Segoe UI', bold: true, align: 'center'
});

slide.addText('Questions?', {
  x: 0.5, y: 5.5, w: 9, h: 0.4,
  fontSize: 14, color: '94A3B8', fontFace: 'Segoe UI', align: 'center'
});

// ============================================================
// SAVE
// ============================================================
const outputPath = 'C:/Users/ak015632/thesis-examples/Thesis_Presentation.pptx';
pptx.writeFile({ fileName: outputPath })
  .then(() => {
    console.log(`\nPresentation saved to: ${outputPath}`);
    console.log(`Total slides: ${TOTAL_SLIDES}`);
    console.log(`Estimated time: ~10 minutes (40-45 seconds per slide)`);
  })
  .catch(err => console.error('Error:', err));
