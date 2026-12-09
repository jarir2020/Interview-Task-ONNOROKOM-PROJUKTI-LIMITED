import argparse
import asyncio
import json
import statistics
import time
import uuid
from dataclasses import dataclass
from typing import Any

import aiohttp


@dataclass
class request_metric:
    status_code: int
    latency_ms: float
    kind: str


def percentile(sorted_values: list[float], pct: float) -> float:
    if not sorted_values:
        return 0.0
    index = int(round((pct / 100.0) * (len(sorted_values) - 1)))
    index = max(0, min(index, len(sorted_values) - 1))
    return sorted_values[index]


async def api_request(
    session: aiohttp.ClientSession,
    method: str,
    url: str,
    payload: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, Any, float]:
    start = time.perf_counter()
    async with session.request(method, url, json=payload, headers=headers) as resp:
        text = await resp.text()
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        data: Any = None
        if text:
            try:
                data = json.loads(text)
            except json.JSONDecodeError:
                data = text
        return resp.status, data, elapsed_ms


async def setup_load_dataset(
    session: aiohttp.ClientSession,
    base_url: str,
    branch_count: int,
    student_count: int,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    run_tag = uuid.uuid4().hex[:8]
    branches: list[dict[str, Any]] = []

    for index in range(branch_count):
        status, data, _ = await api_request(
            session,
            "POST",
            f"{base_url}/branches",
            {"name": f"Load Branch {run_tag}-{index + 1}"},
        )
        if status != 201:
            raise RuntimeError(f"Failed to create branch: {status} {data}")
        branches.append(data)

    status, program, _ = await api_request(
        session,
        "POST",
        f"{base_url}/programs",
        {
            "name": f"Load Program {run_tag}",
            "courses": [
                {"name": "Frontend", "fee": 5000},
                {"name": "Backend", "fee": 5000},
            ],
        },
    )
    if status != 201:
        raise RuntimeError(f"Failed to create program: {status} {program}")

    course_ids = [course["id"] for course in program["courses"]]
    students: list[dict[str, Any]] = []

    async def enroll_one(idx: int) -> dict[str, Any]:
        branch = branches[idx % len(branches)]
        req_status, student_data, _ = await api_request(
            session,
            "POST",
            f"{base_url}/students",
            {
                "name": f"Load Student {run_tag}-{idx}",
                "mobile": f"017{idx:08d}",
                "branch_id": branch["id"],
                "program_id": program["id"],
                "course_ids": course_ids,
                "discount_percent": 0,
            },
        )
        if req_status != 201:
            raise RuntimeError(f"Failed to enroll student {idx}: {req_status} {student_data}")
        return student_data

    semaphore = asyncio.Semaphore(20)

    async def bounded_enroll(idx: int) -> dict[str, Any]:
        async with semaphore:
            return await enroll_one(idx)

    students = await asyncio.gather(*[bounded_enroll(i) for i in range(student_count)])
    return branches, list(students)


async def run_load_test(
    urls: list[str],
    branch_count: int,
    student_count: int,
    total_payments: int,
    concurrency: int,
) -> dict[str, Any]:
    connector = aiohttp.TCPConnector(limit=max(concurrency * 2, 100))
    timeout = aiohttp.ClientTimeout(total=30)

    async with aiohttp.ClientSession(connector=connector, timeout=timeout) as session:
        for url in urls:
            status, body, _ = await api_request(session, "GET", f"{url}/health")
            if status != 200:
                raise RuntimeError(f"Health check failed on {url}: {status} {body}")

        branches, students = await setup_load_dataset(session, urls[0], branch_count, student_count)

        metrics: list[request_metric] = []
        created_payments: list[dict[str, Any]] = []
        overpay_count = 0
        other_errors: list[str] = []

        # Intentionally reuse a subset of hot students to trigger concurrent lock contention + 422 overpays.
        hot_student_pool = students[: min(20, len(students))]
        semaphore = asyncio.Semaphore(concurrency)

        async def fire_payment(index: int) -> None:
            nonlocal overpay_count
            target_url = urls[index % len(urls)]
            target_branch = branches[index % len(branches)]

            # 40% hit hot students with 4000 Tk (total payable is 10000 -> forces contention & 422s)
            if index % 5 < 2:
                target_student = hot_student_pool[index % len(hot_student_pool)]
                amount = 4000
            else:
                target_student = students[index % len(students)]
                amount = 1000

            async with semaphore:
                status, data, latency_ms = await api_request(
                    session,
                    "POST",
                    f"{target_url}/students/{target_student['id']}/payments",
                    {"branch_id": target_branch["id"], "amount": amount},
                    headers={"Idempotency-Key": str(uuid.uuid4())},
                )

            metrics.append(request_metric(status_code=status, latency_ms=latency_ms, kind="payment"))
            if status == 201:
                created_payments.append(data["payment"])
            elif status == 422:
                overpay_count += 1
            else:
                other_errors.append(f"payment {index}: HTTP {status} {data}")

        # Reverse ~5% of payments concurrently after or during burst
        wall_start = time.perf_counter()
        await asyncio.gather(*[fire_payment(i) for i in range(total_payments)])

        reversal_targets = created_payments[::20]

        async def fire_reversal(idx: int, payment: dict[str, Any]) -> None:
            target_url = urls[idx % len(urls)]
            target_branch = branches[idx % len(branches)]
            async with semaphore:
                status, data, latency_ms = await api_request(
                    session,
                    "POST",
                    f"{target_url}/payments/{payment['id']}/reversal",
                    {"reason": "Load test audit reversal", "branch_id": target_branch["id"]},
                )
            metrics.append(request_metric(status_code=status, latency_ms=latency_ms, kind="reversal"))
            if status != 200:
                other_errors.append(f"reversal {payment['id']}: HTTP {status} {data}")

        await asyncio.gather(*[fire_reversal(idx, p) for idx, p in enumerate(reversal_targets)])
        wall_duration_sec = time.perf_counter() - wall_start

        # Audit Invariants across all branches & students
        branch_code_by_id = {b["id"]: b["code"] for b in branches}
        receipts_by_branch: dict[str, list[str]] = {b["id"]: [] for b in branches}

        for payment in created_payments:
            b_id = payment["branch_id"]
            if b_id in receipts_by_branch:
                receipts_by_branch[b_id].append(payment["receipt_number"])

        receipt_audit_ok = True
        receipt_audit_details: list[str] = []
        for b_id, receipt_list in receipts_by_branch.items():
            code = branch_code_by_id[b_id]
            if not receipt_list:
                continue

            sequences: list[int] = []
            for r in receipt_list:
                if len(r) != 10 or not r.startswith(code):
                    receipt_audit_ok = False
                    receipt_audit_details.append(f"Invalid receipt format {r} for branch {code}")
                sequences.append(int(r[3:]))

            sequences.sort()
            if len(set(sequences)) != len(sequences):
                receipt_audit_ok = False
                receipt_audit_details.append(f"Duplicate sequence found for branch {code}")

            # Note: since each branch in this isolated run starts at sequence 1 (or check min..max contiguous if shared DB)
            expected_start = sequences[0]
            for offset, seq in enumerate(sequences):
                if seq != expected_start + offset:
                    receipt_audit_ok = False
                    receipt_audit_details.append(
                        f"Gap detected in branch {code}: expected {expected_start + offset}, got {seq}"
                    )
                    break

        _, all_students, _ = await api_request(session, "GET", f"{urls[0]}/students")
        negative_dues = [s for s in all_students if s["due"] < 0]

        latencies = sorted(m.latency_ms for m in metrics)
        total_requests = len(metrics)
        throughput_rps = total_requests / wall_duration_sec if wall_duration_sec > 0 else 0.0

        summary = {
            "target_urls": urls,
            "concurrency": concurrency,
            "branches_created": len(branches),
            "students_created": len(students),
            "total_payment_requests": total_payments,
            "payments_succeeded_201": len(created_payments),
            "overpayments_rejected_422": overpay_count,
            "reversals_succeeded_200": len(reversal_targets),
            "unexpected_errors": len(other_errors),
            "unexpected_error_samples": other_errors[:5],
            "total_requests_executed": total_requests,
            "wall_duration_seconds": round(wall_duration_sec, 3),
            "throughput_rps": round(throughput_rps, 2),
            "latency_ms": {
                "min": round(min(latencies), 2) if latencies else 0.0,
                "mean": round(statistics.mean(latencies), 2) if latencies else 0.0,
                "p50": round(percentile(latencies, 50), 2),
                "p95": round(percentile(latencies, 95), 2),
                "p99": round(percentile(latencies, 99), 2),
                "max": round(max(latencies), 2) if latencies else 0.0,
            },
            "invariants": {
                "zero_gap_and_zero_duplicate_receipts": receipt_audit_ok,
                "receipt_audit_details": receipt_audit_details,
                "negative_due_count": len(negative_dues),
            },
        }
        return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Student Fee & Due Ledger Async Load Test")
    parser.add_argument(
        "--urls",
        default="http://localhost:8080",
        help="Comma-separated backend URLs (e.g. http://localhost:8080,http://localhost:8081)",
    )
    parser.add_argument("--branches", type=int, default=3, help="Number of branches to create")
    parser.add_argument("--students", type=int, default=100, help="Number of students to enroll")
    parser.add_argument("--payments", type=int, default=500, help="Number of concurrent payment requests")
    parser.add_argument("--concurrency", type=int, default=50, help="Max concurrent in-flight requests")
    args = parser.parse_args()

    urls = [u.strip().rstrip("/") for u in args.urls.split(",") if u.strip()]
    summary = asyncio.run(
        run_load_test(
            urls=urls,
            branch_count=args.branches,
            student_count=args.students,
            total_payments=args.payments,
            concurrency=args.concurrency,
        )
    )
    print(json.dumps(summary, indent=2))

    if summary["unexpected_errors"] > 0:
        raise SystemExit(1)
    if not summary["invariants"]["zero_gap_and_zero_duplicate_receipts"]:
        raise SystemExit(1)
    if summary["invariants"]["negative_due_count"] > 0:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
