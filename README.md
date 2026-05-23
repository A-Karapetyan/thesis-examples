# Microservice Data Management Strategies - Practical Examples

## Bank Transaction System: Saga Pattern vs Two-Phase Commit (2PC)

This repository contains two practical implementations of distributed transaction management patterns for a bank transfer system, demonstrating the key concepts from the thesis **"Development of Data Management Strategies in Microservice Systems"**.

---

## Architecture Overview

Both examples implement the same business logic — **transferring money between bank accounts** — but use fundamentally different approaches to maintain data consistency across microservices.

### Example 1: Saga Pattern (Orchestration)

```
┌─────────────────────────────────────────────────────────────┐
│                    SAGA ORCHESTRATOR                          │
│  (Coordinates the distributed transaction step by step)      │
└──────────┬──────────────┬──────────────┬────────────────────┘
           │              │              │
     ┌─────▼─────┐ ┌─────▼─────┐ ┌─────▼──────────┐
     │  Payment  │ │  Account  │ │  Notification  │
     │  Service  │ │  Service  │ │    Service     │
     └─────┬─────┘ └─────┬─────┘ └────────────────┘
           │              │
     ┌─────▼─────┐ ┌─────▼─────┐
     │ Payment   │ │ Account   │
     │    DB     │ │    DB     │
     └───────────┘ └───────────┘
     
Communication: Asynchronous (RabbitMQ message queues)
Consistency: Eventual Consistency
Failure handling: Compensating Transactions
```

### Example 2: Two-Phase Commit (2PC)

```
┌─────────────────────────────────────────────────────────────┐
│                   2PC COORDINATOR                             │
│  (Manages global transaction with prepare/commit phases)     │
└──────────┬──────────────────────────────┬───────────────────┘
           │                              │
     ┌─────▼─────┐                 ┌─────▼─────┐
     │  Account  │                 │  Payment  │
     │  Service  │                 │  Service  │
     │(Participant)                │(Participant)
     └─────┬─────┘                 └─────┬─────┘
           │                              │
     ┌─────▼─────┐                 ┌─────▼─────┐
     │ Account   │                 │ Payment   │
     │    DB     │                 │    DB     │
     └───────────┘                 └───────────┘

Communication: Synchronous (HTTP REST calls)
Consistency: Strong Consistency (ACID)
Failure handling: Global Abort (all-or-nothing)
```

---

## Quick Start

### Prerequisites
- Docker & Docker Compose installed
- Ports 3000-3003, 4000-4002, 5433-5436, 5672, 15672 available

### Run Saga Pattern Example

```bash
cd saga-pattern
docker compose up --build
```

### Run Two-Phase Commit Example

```bash
cd two-phase-commit
docker compose up --build
```

---

## Testing the Examples

### Saga Pattern (Port 3000)

**Successful Transfer:**
```bash
curl -X POST http://localhost:3000/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromAccount": "ACC-001", "toAccount": "ACC-002", "amount": 500}'
```

**Failed Transfer (insufficient funds - triggers compensation):**
```bash
curl -X POST http://localhost:3000/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromAccount": "ACC-002", "toAccount": "ACC-001", "amount": 99999}'
```

**Failed Transfer (exceeds limit - payment validation fails):**
```bash
curl -X POST http://localhost:3000/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromAccount": "ACC-001", "toAccount": "ACC-002", "amount": 60000}'
```

**Check saga status:**
```bash
curl http://localhost:3000/transfers
curl http://localhost:3000/transfer/{sagaId}
```

**Check account balances:**
```bash
curl http://localhost:3001/accounts
```

**Check notifications:**
```bash
curl http://localhost:3003/notifications
```

---

### Two-Phase Commit (Port 4000)

**Successful Transfer:**
```bash
curl -X POST http://localhost:4000/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromAccount": "ACC-001", "toAccount": "ACC-002", "amount": 500}'
```

**Failed Transfer (insufficient funds - Phase 1 vote NO, global ABORT):**
```bash
curl -X POST http://localhost:4000/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromAccount": "ACC-002", "toAccount": "ACC-001", "amount": 99999}'
```

**Failed Transfer (exceeds limit):**
```bash
curl -X POST http://localhost:4000/transfer \
  -H "Content-Type: application/json" \
  -d '{"fromAccount": "ACC-001", "toAccount": "ACC-002", "amount": 60000}'
```

**Check transaction details:**
```bash
curl http://localhost:4000/transfers
curl http://localhost:4000/transfer/{transactionId}
```

**Check account balances:**
```bash
curl http://localhost:4001/accounts
```

**Check 2PC transaction logs:**
```bash
curl http://localhost:4001/transaction-log
curl http://localhost:4002/transaction-log
```

---

## Comparative Analysis

| Characteristic | Saga Pattern | Two-Phase Commit (2PC) |
|---|---|---|
| **Communication** | Asynchronous (Message Queues) | Synchronous (HTTP/RPC) |
| **Consistency Model** | Eventual Consistency | Strong Consistency (ACID) |
| **Latency** | Lower (no global locks) | Higher (blocking locks) |
| **Throughput** | ~60-70% higher than 2PC | Lower (resource blocking) |
| **Resource Locking** | No global locks | Resources locked between phases |
| **Failure Recovery** | Compensating transactions | Global abort |
| **Scalability** | High (services independent) | Limited (coordinator bottleneck) |
| **Complexity** | Higher (compensation logic) | Lower (simpler protocol) |
| **Data Isolation** | Relaxed (intermediate states visible) | Strict (all-or-nothing) |
| **Single Point of Failure** | No (if using choreography) | Yes (coordinator) |

### When to Use Which?

**Use Saga when:**
- High throughput is required
- Long-running transactions (seconds/minutes)
- Services are geographically distributed
- Eventual consistency is acceptable
- High availability is critical

**Use 2PC when:**
- Strong ACID guarantees are mandatory
- Transactions are short-lived (milliseconds)
- Network is reliable and low-latency
- Financial regulations require strict consistency
- System scale is limited

---

## How Saga Compensation Works (Example Flow)

### Successful Transfer: ACC-001 → ACC-002 ($500)

```
Step 1: Payment Validation → SUCCESS ✓
Step 2: Debit ACC-001 ($500) → SUCCESS ✓
Step 3: Credit ACC-002 ($500) → SUCCESS ✓
Step 4: Send Notification → SUCCESS ✓
Result: SAGA COMPLETED
```

### Failed Transfer (Credit fails): ACC-001 → INVALID ($500)

```
Step 1: Payment Validation → SUCCESS ✓
Step 2: Debit ACC-001 ($500) → SUCCESS ✓
Step 3: Credit INVALID ($500) → FAILED ✗
  ↓ COMPENSATION TRIGGERED (reverse order)
Compensate Step 2: Refund $500 to ACC-001 → SUCCESS ✓
Compensate Step 1: Cancel payment record → SUCCESS ✓
Result: SAGA COMPENSATED (all changes rolled back)
```

---

## How 2PC Works (Example Flow)

### Successful Transfer: ACC-001 → ACC-002 ($500)

```
PHASE 1 (Prepare):
  Coordinator → Account Service (DEBIT):  "Can you debit $500 from ACC-001?"  → VOTE: YES
  Coordinator → Account Service (CREDIT): "Can you credit $500 to ACC-002?"   → VOTE: YES
  Coordinator → Payment Service:          "Can you record this payment?"       → VOTE: YES

DECISION: All voted YES → COMMIT

PHASE 2 (Commit):
  Coordinator → Account Service (DEBIT):  "COMMIT"  → COMMITTED ✓
  Coordinator → Account Service (CREDIT): "COMMIT"  → COMMITTED ✓
  Coordinator → Payment Service:          "COMMIT"  → COMMITTED ✓

Result: TRANSACTION COMMITTED
```

### Failed Transfer (Insufficient funds)

```
PHASE 1 (Prepare):
  Coordinator → Account Service (DEBIT):  "Can you debit $99999?"  → VOTE: NO (insufficient funds)
  Coordinator → Account Service (CREDIT): → VOTE: YES
  Coordinator → Payment Service:          → VOTE: YES

DECISION: NOT all voted YES → ABORT

PHASE 2 (Abort):
  Coordinator → Account Service (DEBIT):  "ABORT"  → ABORTED (lock released)
  Coordinator → Account Service (CREDIT): "ABORT"  → ABORTED (lock released)
  Coordinator → Payment Service:          "ABORT"  → ABORTED

Result: TRANSACTION ABORTED (nothing changed)
```

---

## Project Structure

```
thesis-examples/
├── README.md
├── saga-pattern/                    # Example 1: Saga Pattern
│   ├── docker-compose.yml
│   ├── orchestrator/                # Saga Orchestrator (coordinates steps)
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── index.js
│   ├── account-service/             # Manages bank accounts
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── index.js
│   ├── payment-service/             # Validates payments
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── index.js
│   └── notification-service/        # Sends notifications
│       ├── Dockerfile
│       ├── package.json
│       └── index.js
│
└── two-phase-commit/                # Example 2: Two-Phase Commit
    ├── docker-compose.yml
    ├── coordinator/                 # 2PC Coordinator (manages global txn)
    │   ├── Dockerfile
    │   ├── package.json
    │   └── index.js
    ├── account-service/             # Participant (account operations)
    │   ├── Dockerfile
    │   ├── package.json
    │   └── index.js
    └── payment-service/             # Participant (payment validation)
        ├── Dockerfile
        ├── package.json
        └── index.js
```

---

## Technology Stack

- **Runtime:** Node.js 18
- **Framework:** Express.js
- **Databases:** PostgreSQL 15 (database-per-service pattern)
- **Message Broker:** RabbitMQ 3 (for Saga async communication)
- **Containerization:** Docker & Docker Compose
- **Communication:** REST API (2PC), AMQP (Saga)

---

## Key Thesis Findings Demonstrated

1. **Saga increases throughput by ~60-70% vs 2PC** — Observable by comparing response times and the absence of blocking locks in the Saga example.

2. **2PC provides strong consistency but blocks resources** — The account locking mechanism in 2PC holds resources between PREPARE and COMMIT phases.

3. **Compensation vs Abort** — Saga uses semantic undo (compensating transactions), while 2PC uses atomic abort (nothing is ever partially committed).

4. **Database-per-service** — Each microservice has its own PostgreSQL database, demonstrating data decentralization.

5. **Eventual consistency window** — In the Saga example, there's a brief period where the sender's account is debited but the receiver hasn't been credited yet.

---

## Stopping the Services

```bash
# Saga Pattern
cd saga-pattern
docker compose down -v

# Two-Phase Commit
cd two-phase-commit
docker compose down -v
```

---

## References

- Garcia-Molina, H., & Salem, K. (1987). "Sagas" - Princeton University
- Richardson, C. (2018). "Microservices Patterns" - Manning Publications
- Kleppmann, M. (2017). "Designing Data-Intensive Applications" - O'Reilly
