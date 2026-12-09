# Architecture & Design Decisions (`DECISIONS.md`)

This document explains the engineering choices made where the specification left room for interpretation, the concurrency and accounting trade-offs involved, and what we would evolve in a full production rollout.

---

## 1. Zero-Gap, Branch-Encoded 10-Digit Receipt Numbers (`BBBSSSSSSS`)

- **Format chosen**: 3-digit numeric branch code (`001`–`999`) + 7-digit 1-based contiguous sequence (`0000001`–`9999999`), stored as `CHAR(10)` (e.g., `0010000001`).
  - **Why 3+7**: Supports up to 999 branches nationwide and up to 9,999,999 receipts per branch while keeping the branch immediately identifiable from the prefix.
- **Why PostgreSQL `SEQUENCE` and Redis `INCR` were NOT used**:
  - PostgreSQL `nextval()` is intentionally non-transactional. Any rolled-back transaction (such as a `422` overpayment or validation failure) permanently skips a number, creating audit-failing gaps.
  - Redis `INCR` lives outside PostgreSQL's ACID commit boundary; a DB failure after `INCR` causes a gap, and a Redis restart without fsync-always risks duplicates.
- **Chosen pattern (`branch_receipt_counters` updated last inside ACID transaction)**:
  1. Acquire Redis distributed lock `lock:student:{student_id}`.
  2. Begin PostgreSQL transaction (`ReadCommitted`).
  3. Lock the student row (`SELECT ... FROM students WHERE id = @student_id FOR UPDATE`).
  4. Run **all** validations (`received_at <= utc_now`, branch existence, idempotency replay check, and `amount <= remaining_due`).
  5. **Only after every check passes**, execute:
     ```sql
     UPDATE branch_receipt_counters
     SET last_seq = last_seq + 1
     WHERE branch_id = @branch_id
     RETURNING last_seq;
     ```
  6. Insert `payments` + optional `idempotency_records` and commit.
- **Result**: Failed or rolled-back transactions never increment `last_seq`, while row-level locking on `branch_receipt_counters` keeps sequences strictly gap-free and duplicate-free across multiple application instances. Always locking `students` before `branch_receipt_counters` enforces a single global lock order, preventing deadlocks.

---

## 2. What Redis Stores and Why

The brief asks us to decide what Redis stores and justify why:

1. **Per-Student Distributed Lock (`lock:student:{student_id}`)**:
   - Coordinates concurrent payment and reversal operations on the same student across multiple backend instances using atomic `SET NX PX` with a unique owner token and a Lua compare-and-delete release script.
   - Offloads lock waiting out of PostgreSQL connection pools when multiple cashiers act on the same student at once, while PostgreSQL `SELECT ... FOR UPDATE` still serves as the unbreakable ACID backstop.
2. **Hot Read-Through Caches**:
   - `cache:branches` and `cache:programs` (10-minute TTL): Branches, programs, and courses are queried on nearly every page load while changing rarely. Invalidated immediately on `POST /branches`, `POST /programs`, and `PATCH /courses/{courseId}`.
   - `cache:collection:{branch_id}:{YYYY-MM-DD}` (60s TTL for today, 10m for past days): Daily collection reports aggregate branch payment/reversal scans. Invalidated immediately when a payment or reversal affects that branch and Dhaka date.
   - `cache:due-report:{branch_id}` (2-minute TTL): Caches the bonus program-wise due report and invalidates on enrollment, payment, or reversal.
3. **Payment Idempotency Fast-Path (`idem:payment:{key}`)**:
   - Short-circuits duplicate client retries before opening database transactions (backed durably by `idempotency_records` in PostgreSQL).
4. **Graceful Degradation**:
   - Cache read/write errors fall back cleanly to PostgreSQL rather than failing requests, and `FOR UPDATE` preserves ledger correctness even during temporary Redis disruptions.

---

## 3. Same-Student Concurrency Semantics (Serialize vs. Immediate `409`)

- The spec requires both:
  1. Overpaying due returns `422`, even with concurrent cashiers on the same student.
  2. Concurrent operations (payment, reversal) on the same student must be prevented.
- **Decision**: Serialize concurrent operations on the same student using Redis lock wait/backoff (up to 8 seconds) + PostgreSQL `FOR UPDATE`, returning `409 Conflict` only if lock wait times out under extreme contention (or when reversing an already-reversed payment).
- **Why**: If two cashiers collect valid split installments (e.g., 2,000 Tk and 3,000 Tk on a 5,000 Tk due) at the exact same millisecond, serialization lets both succeed cleanly; and if both try collecting 5,000 Tk on a 5,000 Tk due, the first succeeds (`201`) and the second deterministically sees `due = 0` and returns `422` instead of an ambiguous lock error.

---

## 4. Snake Case JSON & Route Parameter Compatibility

- **Decision**: All JSON API payloads, database tables/columns, DTOs, variables, and helper methods consistently use `snake_case` (configured globally via `JsonNamingPolicy.SnakeCaseLower`), while keeping exact URL paths from the spec (`/courses/{courseId}`, `/students/{studentId}`, `/payments/{paymentId}/reversal`, `/branches/{branchId}/collections?date=YYYY-MM-DD`) mapped to `snake_case` C# parameters via `[FromRoute(Name = "...")]`.
- **Why**: Keeps one consistent naming convention across PostgreSQL, C#, JSON, and TypeScript (`total_payable`, `discount_percent`, `received_at`, `receipt_number`) without changing any API endpoint path.

---

## 5. Enrollment Branch, Fee Snapshots & Rounding

- **Enrollment `branch_id`**: Although the admission UI form does not show a separate branch picker, the page header has the cashier's active branch dropdown, and the Bonus Branch Due Report groups dues for students enrolled in a branch. Therefore `students.branch_id` records the active branch at admission; if an external API caller omits `branch_id` on `POST /students`, the API safely falls back to the first branch ordered by `code`.
- **Course Fee Snapshots**: `enrollment_courses` copies `course_name` and `fee_snapshot` at admission time and `students` persists `total_fee`, `discount_amount`, and `total_payable`. Updating `courses.fee` via `PATCH /courses/{courseId}` never modifies existing students.
- **Discount Rounding**: `discount_percent` accepts `0`–`100` with up to 2 decimal places (`NUMERIC(5,2)`). Discount is computed once on `total_fee` via `Math.Round(((decimal)total_fee * discount_percent) / 100m, 0, MidpointRounding.AwayFromZero)` so `.5` always rounds up (`87.5 -> 88`) without per-course rounding drift.
- **Zero-Fee Courses (`0 Tk`)**: Courses allow integer fees `>= 0`; when saved as `0 Tk`, UI course tables, checklists, and course exports display **Free**, while student financial summaries (`total_payable`, `total_paid`, `due`) keep numeric `0 Tk` formatting so paid-off balances remain distinct from free courses.

---

## 6. Timezone (`Asia/Dhaka`, UTC+6) & Collection Report Rules

- All timestamps are persisted in UTC (`timestamptz`) and formatted in `Asia/Dhaka` regardless of server or client OS timezone.
- If `received_at` is omitted on payment creation, the backend assigns `DateTimeOffset.UtcNow`; if provided, future timestamps (`> DateTimeOffset.UtcNow`) are rejected with `400 Bad Request`.
- Daily collection queries convert Dhaka date `[YYYY-MM-DD 00:00:00+06:00, +1d 00:00:00+06:00)` to UTC bounds:
  - Payments are counted on `received_at`'s Dhaka day at `payment.branch_id`.
  - Reversals are counted on `reversed_at`'s Dhaka day at the **original payment's `branch_id`**.
  - `net_collection = total_collected - total_reversed` (can be negative on a day if reversals exceed new collections, accurately reflecting net branch cash outflow).

---

## 7. Double-Click & Idempotency Protection

- **Frontend**: Payment and reversal submit handlers enforce a synchronous `useRef<boolean>` lock (blocking duplicate clicks within the same render tick) alongside disabled button states and a per-attempt `Idempotency-Key` UUID header on payments.
- **Backend**: `Idempotency-Key` replays exact `201` responses from Redis/`idempotency_records` without re-charging or consuming another receipt sequence. Duplicate reversals return `409 Conflict`, and reversed receipt numbers are never reused.

---

## 8. Trade-offs & What We Would Change for Production

1. **Authentication & Audit Trail**: The assignment specifies no login. In production, add cashier/admin authentication (RBAC), record `created_by_user_id` and `reversed_by_user_id`, and restrict admin fee edits.
2. **Idempotency Retention & Partitioning**: Add a background cleanup job (or partitioned table) to prune expired `idempotency_records` (e.g., older than 7 days), and partition `payments` by year/quarter as volume grows.
3. **Database Connection Pooling & Read Replicas**: Place PgBouncer in transaction-pooling mode in front of PostgreSQL and route heavy reporting queries (`GET /branches/{id}/collections`, `due-report`) to read replicas.
4. **Distributed Locking Resilience**: With multiple Redis nodes, upgrade the single-instance Redis mutex to Redlock/Sentinel-backed quorum or rely purely on PostgreSQL advisory locks when Redis is unavailable, and add Prometheus/OpenTelemetry metrics for lock wait times and `422`/`409` rates.
5. **Sequential Receipt Throughput at Hyper-Scale**: Updating a single `branch_receipt_counters` row per branch serializes commits on that branch (~microseconds per commit). If a single branch ever needed thousands of writes per second, receipts could be partitioned per counter desk (`BBBDDSSSSS`) or batched with strict audit reconciliation.

---

## 9. Audit-Safe CRUD Controls, Pagination & Exports

- **Guarded Edits and Deletes vs. Spec Immutability**:
  - **Payments** remain strictly immutable (Reverse-only; no Edit or Delete actions).
  - **Branches, Programs, Courses, and Students** support modal `Edit` and `Delete` actions, enforced server-side: branch `code` and student financial snapshots (`total_fee`, `discount_*`, `total_payable`, `enrollment_courses`) cannot be modified after creation, and `DELETE` returns `409 Conflict` whenever dependent enrollments or payment receipts exist (checked under per-student locking for student deletes so concurrent payments cannot race deletion).
- **Backwards-Compatible Client Sorting, Pagination & Full-Dataset Export**:
  - Keeping `GET /branches`, `GET /programs`, and `GET /students` returning plain JSON arrays preserves 100% compatibility with the assignment's API contract while `<Data_Table />` delivers instant sorting arrows, pagination (`10`/`25`/`50` rows), and full filtered/sorted PDF (`jspdf` + `jspdf-autotable`) and Excel (`.xlsx` via `write-excel-file/browser`) exports lazy-loaded on demand. For multi-thousand-row production scale, add cursor/offset server pagination with `X-Total-Count` headers.
