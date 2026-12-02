import hashlib
import time
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import discovery, interview, metrics, observability, resume, tracker, voice, whackiest
from app.api.routes.observability import record_request_event
from app.core.database import init_db


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    yield


app = FastAPI(title="ARK Backend API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(resume.router)
app.include_router(interview.router)
app.include_router(discovery.router)
app.include_router(tracker.router)
app.include_router(voice.router)
app.include_router(metrics.router)
app.include_router(observability.router)
app.include_router(whackiest.router)


@app.middleware("http")
async def observability_middleware(request: Request, call_next):
    # Exclude dashboard polling/reset itself so it doesn't inflate live traffic metrics
    if request.url.path.startswith("/api/observability/"):
        return await call_next(request)

    start = time.perf_counter()
    status_code = 500
    try:
        response = await call_next(request)
        status_code = response.status_code
        return response
    finally:
        latency_ms = (time.perf_counter() - start) * 1000.0
        host = request.client.host if request.client else "unknown"
        ua = request.headers.get("user-agent", "")
        device_id = hashlib.sha256(f"{host}:{ua}".encode("utf-8")).hexdigest()[:12]
        record_request_event(
            method=request.method,
            path=request.url.path,
            status_code=status_code,
            latency_ms=latency_ms,
            device_id=device_id,
        )


@app.get("/health")
async def health():
    return {"status": "ok", "service": "ark-backend"}
