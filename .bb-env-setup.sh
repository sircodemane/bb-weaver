#!/usr/bin/env bash
# bb runs this in each new worktree. Install the workspace dependencies from the lockfile.
set -euo pipefail
# --ignore-scripts: better-sqlite3 ships prebuilt binaries, but npm tries to build it with node-gyp, which needs Python.
npm ci --ignore-scripts --no-audit --no-fund
