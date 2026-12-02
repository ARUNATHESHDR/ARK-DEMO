import math
import time
from collections import deque
from datetime import datetime, timezone
from typing import Any, Deque, Dict

from fastapi import APIRouter

router = APIRouter(prefix="/api/observability", tags=["observability"])

# Rolling buffer of real HTTP requests observed by FastAPI middleware.
REQUEST_EVENTS: Deque[Dict[str, Any]] = deque(maxlen=2000)


def record_request_event(
    method: str,
    path: str,
    status_code: int,
    latency_ms: float,
    device_id: str,
) -> None:
    now = time.time()
    REQUEST_EVENTS.append(
        {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "ts_epoch": now,
            "method": method,
            "path": path,
            "status_code": status_code,
            "latency_ms": round(latency_ms, 2),
            "is_error": status_code >= 400,
            "device_id": device_id,
        }
    )


@router.get("/metrics")
async def get_observability_metrics():
    now = time.time()
    events = list(REQUEST_EVENTS)

    last_60s = [e for e in events if now - e["ts_epoch"] <= 60]
    last_5m = [e for e in events if now - e["ts_epoch"] <= 300]

    total_requests = len(events)
    failed_requests = sum(1 for e in events if e["is_error"])
    error_rate = round((failed_requests / total_requests) * 100, 2) if total_requests else 0.0

    latencies = sorted(e["latency_ms"] for e in events)
    avg_latency = round(sum(latencies) / len(latencies), 2) if latencies else 0.0
    p95_idx = max(0, math.ceil(0.95 * len(latencies)) - 1) if latencies else 0
    p95_latency = round(latencies[p95_idx], 2) if latencies else 0.0

    active_devices = len({e["device_id"] for e in last_5m})

    # Build 10 buckets of 30s each (last 5 minutes) for live charting
    series = []
    for i in range(9, -1, -1):
        bucket_end = now - i * 30
        bucket_start = bucket_end - 30
        in_bucket = [e for e in last_5m if bucket_start < e["ts_epoch"] <= bucket_end]
        b_lat = round(sum(e["latency_ms"] for e in in_bucket) / len(in_bucket), 1) if in_bucket else 0.0
        series.append(
            {
                "label": f"-{i * 30}s" if i > 0 else "now",
                "requests": len(in_bucket),
                "errors": sum(1 for e in in_bucket if e["is_error"]),
                "avg_latency_ms": b_lat,
            }
        )

    return {
        "rpm": len(last_60s),
        "total_requests": total_requests,
        "failed_requests": failed_requests,
        "error_rate_percent": error_rate,
        "avg_latency_ms": avg_latency,
        "p95_latency_ms": p95_latency,
        "active_devices": active_devices,
        "series": series,
        "recent_logs": list(reversed(events[-30:])),
    }


@router.post("/reset")
async def reset_observability_metrics():
    REQUEST_EVENTS.clear()
    return await get_observability_metrics()
