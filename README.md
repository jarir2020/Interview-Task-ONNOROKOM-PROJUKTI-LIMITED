# Student Fee & Due Ledger

Full-stack multi-branch student fee ledger built with **C# (.NET 10 / ASP.NET Core)**, **PostgreSQL**, **Redis**, and **React + TypeScript**.

## Key Features

- **Left-Sidebar Dashboard & Ideal CRUD Tables**: Collapsible left-sidebar layout (responsive mobile drawer + persistent top active-branch selector) with modal Create/Edit/Delete forms, sortable column arrows (`⇅`/`▲`/`▼`), pagination (`10`/`25`/`50` rows), and **Export as PDF / Excel** dropdown across management & report views.
- **Admin Setup (Branches, Programs & Courses)**: Create, rename, and delete branches (`001`, `002`, ...; `409` guarded when in use), create/rename/delete programs, and edit/delete courses without altering previously enrolled student fee snapshots.
- **Admission (ভর্তি)**: Enroll students under the active cashier branch, select multiple courses, apply `%` discounts (`0`–`100`, up to 2 decimals, half-up rounding e.g. `87.5 -> 88`), and inspect frozen course-wise fee snapshots.
- **Student List & Details**: Search students by name or mobile, edit student identity (`name`/`mobile`) or delete zero-receipt enrollments (`409` guarded once payments exist), inspect course-wise fee snapshots and remaining due, record payments (`টাকা নাও`) with optional Bangladesh-time `received_at` and double-click/idempotency guards, and reverse erroneous payments once (`409 Conflict` on duplicate reversal).
- **Zero-Gap 10-Digit Branch Receipts**: Format `BBBSSSSSSS` (3-digit branch code + 7-digit contiguous sequence), guaranteed gap-free and duplicate-free across multiple app instances and concurrent failed payments.
- **Daily Collection & Bonus Due Report**: Cash reconciliation using `Asia/Dhaka` (`UTC+6`) day boundaries with reversals attributed to the original payment's branch, plus program-wise branch due breakdown (`GET /branches/{branchId}/due-report`).

---

## Project Structure

```text
├── backend/
│   ├── StudentLedger.sln
│   ├── Dockerfile
│   ├── src/
│   │   ├── StudentLedger.Domain/         # Entities, fee/receipt/Dhaka timezone helpers
│   │   ├── StudentLedger.Application/    # DTOs, error types, Redis interface
│   │   ├── StudentLedger.Infrastructure/ # EF Core + Npgsql, migrations, FOR UPDATE, Redis
│   │   └── StudentLedger.Api/            # REST endpoints, middleware, Program.cs
│   └── tests/
│       └── StudentLedger.Tests/          # xUnit unit, integration, concurrency, multi-instance tests
├── frontend/
│   ├── Dockerfile
│   ├── .env.example                      # VITE_API_BASE_URL=http://localhost:8080
│   └── src/                              # React + TypeScript + Vite + Tailwind UI
├── loadtest/
│   ├── load_test.py                      # Async aiohttp load test + post-run invariant verifier
│   └── requirements.txt
├── docker/
│   └── nginx-lb.conf                     # Round-robin load balancer across 2 backend replicas
└── docker-compose.yml                    # Full multi-instance stack (Postgres, Redis, 2x API, UI)
```

---

## Running the Application

### Option A: One-Command Multi-Instance Stack (Docker Compose)

Runs PostgreSQL 18, Redis 8, **2 concurrent backend instances** (`backend_1` and `backend_2`) behind Nginx on `http://localhost:8080`, and the React UI on `http://localhost:5173`:

```bash
docker compose up --build
```

- Frontend UI: `http://localhost:5173`
- Backend API (load-balanced across 2 replicas): `http://localhost:8080`
- Health check: `http://localhost:8080/health`

---

### Option B: Running Locally (Native .NET 10 + Node.js)

#### Prerequisites
- **.NET SDK 10.0** (or .NET 8+ compatible runtime/SDK matching `net10.0`)
- **PostgreSQL** running on `127.0.0.1:5432`
- **Redis** running on `127.0.0.1:6379`
- **Node.js 20+** and `npm`

#### 1. Create PostgreSQL Role & Databases

```bash
sudo -u postgres psql -c "CREATE ROLE student_ledger WITH LOGIN PASSWORD 'student_ledger_dev';"
sudo -u postgres createdb -O student_ledger student_ledger
sudo -u postgres createdb -O student_ledger student_ledger_test
```

#### 2. Configure Environment Variables (Optional Overrides)

The backend reads PostgreSQL, Redis, and URL settings from environment variables (falling back to `appsettings.json` defaults for local development):

| Variable | Default | Description |
|---|---|---|
| `ASPNETCORE_URLS` | `http://localhost:8080` | Backend listen URL |
| `ConnectionStrings__Postgres` | `Host=127.0.0.1;Port=5432;Database=student_ledger;Username=student_ledger;Password=student_ledger_dev` | Primary PostgreSQL connection string (`POSTGRES_CONNECTION`, `DATABASE_URL`, or `DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` also supported) |
| `ConnectionStrings__Redis` | `127.0.0.1:6379,abortConnect=false` | Redis connection string (`REDIS_CONNECTION` or `REDIS_HOST`/`REDIS_PORT` also supported) |
| `VITE_API_BASE_URL` | `http://localhost:8080` | Backend base URL used by the React frontend |

#### 3. Start Backend (`http://localhost:8080`)

EF Core migrations run automatically at startup under a PostgreSQL advisory lock (`Database_Migrator`), so no manual migration command is required:

```bash
cd backend
dotnet run --project src/StudentLedger.Api/StudentLedger.Api.csproj
```

*(Note: If running a second local instance manually on another port, pass `--no-launch-profile` so `launchSettings.json` does not override `ASPNETCORE_URLS`, e.g. `ASPNETCORE_URLS=http://localhost:8081 dotnet run --no-launch-profile --project src/StudentLedger.Api/StudentLedger.Api.csproj`.)*

#### 4. Start Frontend (`http://localhost:5173`)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Running Automated Tests

### Backend Unit, Integration, Concurrency & Multi-Instance Tests

Integration tests run against real PostgreSQL (`student_ledger_test` by default, or `TEST_POSTGRES_CONNECTION`) and Redis DB 15 (`TEST_REDIS_CONNECTION`):

```bash
cd backend
dotnet test StudentLedger.sln -v n
```

Observed suite coverage (**21 / 21 passing**):
- **Unit tests (13 cases)**: Half-up discount rounding (`87.5 -> 88`), 2-decimal validation, 10-digit receipt formatting, `Asia/Dhaka` (`UTC+6`) midnight boundaries.
- **Integration & invariant tests (5 cases)**: Course fee snapshot invariance after `PATCH /courses/{courseId}`, overpayment `422` leaving receipt sequences gap-free, `Idempotency-Key` replay, single-reversal `409` conflict, Dhaka day boundary & cross-branch reversal reporting, branch due report aggregation, and guarded `PATCH`/`DELETE` CRUD invariants (`409` when deleting referenced branches, programs, courses, or students with receipt history).
- **Multi-instance concurrency tests (3 cases)**: Parallel payments across 2 independent `WebApplicationFactory<Program>` instances, concurrent payment + reversal serialization on the same student, and 60 parallel valid + failing payments verifying zero gaps and zero duplicate receipts.

### Frontend Lint & TypeScript Production Build

```bash
cd frontend
npm run lint
npm run build
```

---

## Load Testing (`loadtest/load_test.py`)

Install `aiohttp` (`pip install -r loadtest/requirements.txt`) if not already installed, then run against one or multiple live backend instances:

```bash
python3 loadtest/load_test.py \
  --urls http://127.0.0.1:8080,http://127.0.0.1:8081 \
  --branches 3 \
  --students 100 \
  --payments 500 \
  --concurrency 50
```

### Observed Load Test Results (Two Live Backend Instances on `8080` & `8081`)

Executed against 2 Release-mode ASP.NET Core instances sharing PostgreSQL 18 and Redis 8, with 50 concurrent workers firing 500 payment requests (including intentional hot-student contention and overpayments) followed by reversals:

| Metric | Observed Result |
|---|---|
| Target Backend Instances | `http://127.0.0.1:8080`, `http://127.0.0.1:8081` |
| Concurrency | `50` workers |
| Requests Executed | `516` (`500` payments + `16` reversals) |
| Payments Succeeded (`201`) | `316` |
| Overpayments Rejected (`422`) | `184` |
| Reversals Succeeded (`200`) | `16` |
| Unexpected Errors | `0` |
| Total Wall Time | `3.403 s` |
| Throughput | `151.61 req/s` (~9,096 req/min) |
| Latency (`min` / `p50` / `mean` / `p95` / `p99` / `max`) | `10.23 ms` / `119.66 ms` / `300.22 ms` / `1914.22 ms` / `2062.94 ms` / `2363.26 ms` |
| Zero-Gap & Zero-Duplicate Receipt Audit | **PASS** (`true`) |
| Negative Student Dues | **`0`** |

---

## API Quick Reference

| Method & Path | Purpose |
|---|---|
| `GET /health` | Readiness probe (PostgreSQL & Redis) |
| `POST /branches`, `GET /branches`, `PATCH /branches/{branchId}`, `DELETE /branches/{branchId}` | Create, list, rename, or safely delete unused branches (`409` if in use) |
| `POST /programs`, `GET /programs`, `PATCH /programs/{programId}`, `DELETE /programs/{programId}` | Create, list, rename, or safely delete unused programs (`409` if in use) |
| `PATCH /courses/{courseId}`, `DELETE /courses/{courseId}` | Update course name/fee (future enrollments only) or delete unused courses |
| `POST /students`, `GET /students?search=`, `GET /students/{studentId}`, `PATCH /students/{studentId}`, `DELETE /students/{studentId}` | Enroll, search, inspect ledger, edit identity, or delete unpaid enrollments (`409` if receipts exist) |
| `POST /students/{studentId}/payments` | Record payment (supports `Idempotency-Key`) |
| `POST /payments/{paymentId}/reversal` | Reverse payment once (`409` on repeat) |
| `GET /branches/{branchId}/collections?date=YYYY-MM-DD` | Daily branch collection report (`Asia/Dhaka`) |
| `GET /branches/{branchId}/due-report` | Bonus: branch due report grouped by program |
