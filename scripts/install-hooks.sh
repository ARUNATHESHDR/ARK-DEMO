#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOOK_PATH="$REPO_ROOT/.git/hooks/prepare-commit-msg"

cat <<'EOF' > "$HOOK_PATH"
#!/usr/bin/env bash
REPO_ROOT="$(git rev-parse --show-toplevel)"
exec python3 "$REPO_ROOT/scripts/whackiest_commit.py" "$@"
EOF

chmod +x "$HOOK_PATH"
chmod +x "$REPO_ROOT/scripts/whackiest_commit.py"
echo "Installed wHACKiest prepare-commit-msg hook at $HOOK_PATH"
