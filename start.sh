#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"
VENV_DIR="$BACKEND_DIR/.venv"
REQ_FILE="$BACKEND_DIR/requirements.txt"
REQ_STAMP="$VENV_DIR/.requirements.stamp"
PKG_FILE="$FRONTEND_DIR/package.json"
NPM_STAMP="$FRONTEND_DIR/node_modules/.install.stamp"

BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
  trap - INT TERM EXIT
  echo ""
  echo "Stopping ARK servers..."
  if [ -n "$FRONTEND_PID" ] && kill -0 "$FRONTEND_PID" 2>/dev/null; then
    kill "$FRONTEND_PID" 2>/dev/null || true
  fi
  if [ -n "$BACKEND_PID" ] && kill -0 "$BACKEND_PID" 2>/dev/null; then
    kill "$BACKEND_PID" 2>/dev/null || true
  fi
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Error: '$1' is required but was not found on your PATH."
    exit 1
  fi
}

require_cmd python3
require_cmd node
require_cmd npm

echo "==> Checking Python backend environment..."
if [ ! -d "$VENV_DIR" ]; then
  echo "Creating virtual environment in backend/.venv..."
  python3 -m venv "$VENV_DIR"
fi

if [ ! -f "$REQ_STAMP" ] || [ "$REQ_FILE" -nt "$REQ_STAMP" ]; then
  echo "Installing backend dependencies from requirements.txt..."
  "$VENV_DIR/bin/pip" install --upgrade pip >/dev/null
  "$VENV_DIR/bin/pip" install -r "$REQ_FILE"
  touch "$REQ_STAMP"
fi

if [ ! -f "$BACKEND_DIR/.env" ]; then
  cp "$BACKEND_DIR/.env.example" "$BACKEND_DIR/.env"
  echo "Created backend/.env from .env.example."
  echo "Reminder: add your ELEVENLABS_API_KEY and GROQ_API_KEY in backend/.env."
fi

if grep -q "your_elevenlabs_api_key_here" "$BACKEND_DIR/.env" 2>/dev/null; then
  echo "Warning: ELEVENLABS_API_KEY in backend/.env still has the placeholder value."
fi

echo "==> Checking frontend dependencies..."
if [ ! -d "$FRONTEND_DIR/node_modules" ] || [ ! -f "$NPM_STAMP" ] || [ "$PKG_FILE" -nt "$NPM_STAMP" ]; then
  echo "Installing frontend packages..."
  (cd "$FRONTEND_DIR" && npm install)
  touch "$NPM_STAMP"
fi

if command -v lsof >/dev/null 2>&1; then
  for port in 8000 5173; do
    if lsof -iTCP:"$port" -sTCP:LISTEN -t >/dev/null 2>&1; then
      echo "Error: Port $port is already in use. Stop the existing process and re-run ./start.sh."
      exit 1
    fi
  done
fi

echo "==> Starting FastAPI backend on http://localhost:8000 ..."
(
  cd "$BACKEND_DIR"
  exec "$VENV_DIR/bin/uvicorn" app.main:app --reload --port 8000
) &
BACKEND_PID=$!

echo "==> Starting Vite frontend on http://localhost:5173 ..."
(
  cd "$FRONTEND_DIR"
  exec npm run dev -- --port 5173
) &
FRONTEND_PID=$!

echo "==> Waiting for servers to come online..."
for _ in $(seq 1 40); do
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    echo "Error: Backend process exited unexpectedly."
    exit 1
  fi
  if ! kill -0 "$FRONTEND_PID" 2>/dev/null; then
    echo "Error: Frontend process exited unexpectedly."
    exit 1
  fi
  if command -v curl >/dev/null 2>&1; then
    if curl -fsS "http://localhost:8000/health" >/dev/null 2>&1 && curl -fsS "http://localhost:5173" >/dev/null 2>&1; then
      break
    fi
  fi
  sleep 0.5
done

echo ""
echo "ARK is running:"
echo "  Frontend: http://localhost:5173"
echo "  Backend:  http://localhost:8000 (docs at http://localhost:8000/docs)"
echo "  Press Ctrl+C to stop both servers."
echo ""

if command -v open >/dev/null 2>&1; then
  open "http://localhost:5173" >/dev/null 2>&1 || true
fi

wait "$BACKEND_PID" "$FRONTEND_PID"
