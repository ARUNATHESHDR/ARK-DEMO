import os
import subprocess
import sys
import tempfile
from pathlib import Path

import httpx

from app.core.config import settings


def execute_cloudflare_code(code: str) -> str:
    """Execute LLM-generated code in the remote Cloudflare Code Mode Worker."""
    url = settings.CLOUDFLARE_CODEMODE_URL.rstrip("/")
    if not url.endswith("/execute"):
        url = f"{url}/execute"
    try:
        with httpx.Client(timeout=settings.CODE_MODE_TIMEOUT_SEC + 5) as client:
            resp = client.post(url, json={"code": code})
            resp.raise_for_status()
            data = resp.json()
            if data.get("error"):
                return f"Cloudflare Code Mode Error:\n{data['error']}"
            return str(data.get("result") or "(No output returned.)")
    except Exception as e:
        return f"Cloudflare Worker execution failure: {str(e)}"


def execute_python_code(code: str) -> str:
    """
    Code Mode Sandbox Runner:
    Routes to the Cloudflare Code Mode Worker when CLOUDFLARE_CODEMODE_URL is set,
    otherwise executes in an isolated local Python subprocess with `app.sdk.ark_tools`.
    """
    if settings.CLOUDFLARE_CODEMODE_URL:
        return execute_cloudflare_code(code)
    backend_root = Path(__file__).resolve().parents[2]
    # Set PYTHONPATH to backend root so `import app...` resolves seamlessly
    env = os.environ.copy()
    env["PYTHONPATH"] = str(backend_root)

    with tempfile.NamedTemporaryFile(mode="w", suffix=".py", delete=True) as tmp:
        tmp.write(code)
        tmp.flush()
        try:
            result = subprocess.run(
                [sys.executable, tmp.name],
                cwd=str(backend_root),
                env=env,
                capture_output=True,
                text=True,
                timeout=settings.CODE_MODE_TIMEOUT_SEC,
            )
            output = result.stdout.strip()
            if result.returncode != 0:
                err = result.stderr.strip()
                return f"Execution Error (exit {result.returncode}):\n{err}"
            return output or "(No output printed. Please print the filtered result.)"
        except subprocess.TimeoutExpired:
            return f"Execution timed out after {settings.CODE_MODE_TIMEOUT_SEC}s."
        except Exception as e:
            return f"Sandbox execution failure: {str(e)}"
