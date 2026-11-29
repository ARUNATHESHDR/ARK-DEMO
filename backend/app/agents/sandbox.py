import os
import subprocess
import sys
import tempfile
from pathlib import Path

from app.core.config import settings


def execute_python_code(code: str) -> str:
    """
    Code Mode Sandbox Runner:
    Executes LLM-generated Python code in an isolated subprocess with access to `app.sdk.ark_tools`.
    Only stdout/stderr is returned to the LLM, keeping raw massive API payloads out of the context window.
    """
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
