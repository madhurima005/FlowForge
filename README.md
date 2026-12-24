# FlowForge

A distributed workflow orchestration engine built using Node.js,
React, MongoDB, Redis and BullMQ.

FlowForge enables users to visually design, version, execute and
monitor Directed Acyclic Graph (DAG) workflows using asynchronous
workers, parallel task scheduling and fault-tolerant execution.

## Key Features

- Visual drag-and-drop workflow builder
- DAG validation using topological sorting
- Immutable published workflow versions
- Asynchronous job processing using Redis and BullMQ
- Horizontally scalable worker processes
- Parallel execution of independent DAG branches
- Automatic retries with exponential backoff
- Worker leases and heartbeat mechanisms
- Checkpoint-based execution recovery
- Claim-token-based stale worker protection
- Execution history and task-level monitoring
- Redis-backed session authentication

## System Architecture

```mermaid
flowchart TD
    A[React Frontend] --> B[Express API]
    B --> C[(MongoDB)]
    B --> D[(Redis Sessions)]
    B --> E[Redis BullMQ Queue]

    E --> F[Worker 1]
    E --> G[Worker 2]
    E --> H[Worker N]

    F --> I[DAG Execution Engine]
    G --> I
    H --> I

    I --> J[Task Handlers]
    I --> K[Retry Mechanism]
    I --> L[Checkpoint Recovery]

    I --> C
```

## Technology Stack

| Layer | Technology |
|-------|------------|
| Frontend | React, React Flow, Axios |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| Authentication | Redis Sessions, HTTP-only Cookies |
| Message Queue | BullMQ, Redis |
| Execution Engine | Custom DAG Scheduler |
| Testing | Node.js Test Runner |
| Development | Docker, Git |

## Workflow Execution Lifecycle

1. A user creates a workflow using the visual builder.
2. Nodes and edges are validated as a DAG.
3. The workflow is published as an immutable version.
4. An execution record is created in MongoDB.
5. An execution job is submitted to the Redis queue.
6. An available worker atomically claims the execution.
7. The engine determines task dependencies.
8. Independent tasks execute concurrently.
9. Task outputs and execution checkpoints are persisted.
10. The frontend retrieves execution status and results.

## Parallel DAG Execution

FlowForge uses topological sorting and dependency-aware scheduling
to execute independent branches concurrently.

```mermaid
flowchart TD
    A[Trigger] --> B[Task A]
    A --> C[Task B]
    B --> D[Transform]
    C --> D
```

Tasks A and B execute concurrently.

The Transform node executes only after both parent tasks complete
successfully.

Concurrency limits prevent uncontrolled parallel execution.

## Fault Tolerance

### Worker Leases and Heartbeats

Each execution is assigned a worker identity, claim token and
expiring lease.

- Lease duration: 60 seconds
- Heartbeat interval: 10 seconds
- Lease ownership is checked before protected database writes.
- Expired executions can be reclaimed.
- Stale workers cannot overwrite execution results after losing
  ownership.

### Checkpoint Recovery

Completed task outputs are persisted in MongoDB.

When an interrupted execution is recovered, the engine:

1. Identifies previously completed tasks.
2. Restores their persisted outputs.
3. Skips completed tasks.
4. Resumes unfinished tasks.

A compound unique index on executionId and nodeId prevents
duplicate task records for the same execution.

### Retry Mechanism

Transient failures are retried using exponential backoff.

| Attempt | Delay before attempt |
|---------|----------------------|
| 1 | Immediate |
| 2 | 1 second |
| 3 | 2 seconds |

Task attempt counts are persisted for monitoring and debugging.

## Workflow Versioning

Every execution references a specific published workflow version.

```mermaid
flowchart LR
    A[Workflow] --> B[Version 1]
    A --> C[Version 2]
    B --> D[Execution A]
    C --> E[Execution B]
```

Publishing a new version does not modify the workflow definition
used by existing executions.

Published versions are immutable.

## Supported Node Types

| Node | Purpose |
|------|---------|
| Trigger | Provides initial workflow input |
| HTTP | Executes an allowlisted HTTPS GET request |
| Transform | Merges configured values into input |
| Delay | Pauses task execution for a configured duration |

## Performance Benchmarks

### Parallel DAG Benchmark

Test workflow:

Trigger → Two independent 8-second delay tasks → Transform

| Metric | Sequential | Parallel |
|--------|------------|----------|
| Execution duration | 18.62 seconds | 10.67 seconds |
| Node concurrency | 1 | 3 |

Results:

- 42.7% reduction in execution time
- 1.74x execution speedup
- Independent task execution verified using timestamps
- Dependency synchronization preserved

These results represent individual controlled development runs,
not a production-scale load test.

### Worker Crash Recovery Test

A worker was terminated while processing a workflow.

| Metric | Observed Result |
|--------|-----------------|
| Execution recovered | Yes |
| Replacement worker | Verified |
| Recovery count | 1 |
| Completed tasks reused | Yes |
| Interrupted task attempts | 2 |
| Duplicate task records | 0 |
| Final execution status | Completed |

## API Reference

### Authentication

| Method | Endpoint |
|--------|----------|
| POST | /api/auth/register |
| POST | /api/auth/login |
| POST | /api/auth/logout |
| GET | /api/me |

### Workflows

| Method | Endpoint |
|--------|----------|
| POST | /api/workflows |
| GET | /api/workflows |
| GET | /api/workflows/:id |
| PATCH | /api/workflows/:id |
| DELETE | /api/workflows/:id |

### Workflow Versioning

| Method | Endpoint |
|--------|----------|
| POST | /api/workflows/:id/versions |
| GET | /api/workflows/:id/versions |
| GET | /api/workflows/:id/versions/:version |
| PATCH | /api/workflows/:id/versions/:version |
| POST | /api/workflows/:id/versions/:version/publish |

### Executions

| Method | Endpoint |
|--------|----------|
| POST | /api/workflows/:id/execute |
| GET | /api/workflows/:id/executions |
| GET | /api/workflows/:id/executions/:executionId |

## Getting Started

### Prerequisites

- Node.js 22+ (tested locally with Node.js 24)
- MongoDB replica set or MongoDB Atlas
- Redis
- Docker (optional, for running Redis locally)

### Start Redis

```bash
docker run --name flowforge-redis -p 127.0.0.1:6379:6379 -d redis:7
```

### Backend Setup

```bash
cd flowforge-backend
npm install
```

Create a `.env` file using `.env.example` and configure the
MongoDB and Redis connection strings.

Start the API server:

```bash
npm run dev
```

Start the worker in a separate terminal:

```bash
npm run worker
```

### Frontend Setup

```bash
cd flowforge-frontend
npm install
npm run dev
```

Frontend: http://localhost:5173

Backend: http://localhost:5000

## Scaling Workers

Worker concurrency is configurable through environment variables.

```env
WORKER_CONCURRENCY=3
NODE_CONCURRENCY=3
```

Worker concurrency controls how many workflow jobs a single
worker process can process concurrently.

Node concurrency controls how many independent nodes within
an individual workflow can execute concurrently.

Additional worker processes can be started to consume jobs
from the shared Redis queue.

## Testing

Run the backend tests:

```bash
node --test
```

Run the concurrency benchmark after configuring the benchmark
account and published workflow:

```bash
node benchmarks/concurrency.js
```

Test scenarios include:

- Retry handling
- Checkpoint reuse
- Stale worker rejection
- Worker ownership loss
- Worker crash recovery
- Parallel task scheduling
- Workflow version isolation

## Engineering Decisions

| Problem | Solution |
|---------|----------|
| Blocking API requests | Asynchronous BullMQ jobs |
| Invalid dependency graphs | Topological sorting |
| Concurrent task execution | Dependency-aware scheduling |
| Worker crashes | Expiring leases and recovery |
| Stale worker writes | Claim-token ownership checks |
| Repeated completed tasks | Persisted checkpoints |
| Duplicate task records | Compound unique indexes |
| Temporary failures | Exponential backoff |
| Workflow modifications | Immutable published versions |

## Current Limitations

- Execution recovery is bounded.
- Arbitrary external side effects are not guaranteed exactly-once.
- HTTP nodes support allowlisted GET requests.
- Parallel execution occurs within individual workflow workers.
- MongoDB and Redis job submission are not coordinated through
  a transactional outbox.
- Production-scale performance has not yet been evaluated.

## Author

Madhurima Dutta

Built as a backend engineering project exploring distributed
systems, asynchronous processing, workflow orchestration and
fault-tolerant execution.