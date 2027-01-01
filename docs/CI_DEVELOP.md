# `develop` CI (`test-develop.yml`)

Runs on every push to **`develop`**: lint, Electron heuristics, unit tests, Playwright (browser + **xvfb** Electron perf).

## CURSOR_API_KEY (optional)

When **`test-develop.yml`** fails, an optional job can dispatch a Cursor Cloud fix agent.

1. Create a [Cursor API key](https://cursor.com) with Cloud Agent access.
2. Repo **Settings → Secrets and variables → Actions** → **New repository secret**
3. Name: **`CURSOR_API_KEY`**
4. Paste the key value.

If the secret is **missing**, the workflow logs **`CURSOR_API_KEY not set — skipping CI auto-fix dispatch`** and continues without dispatching.