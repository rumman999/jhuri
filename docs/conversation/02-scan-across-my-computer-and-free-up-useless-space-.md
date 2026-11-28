# 2. scan across my computer and free up useless space that are taken by ca…

_2026-11-27 17:25 UTC_

## Prompt

> scan across my computer and free up useless space that are taken by cache and npm packages and venvs

## What Claude did


I'll scan before deleting anything, so I can separate pure caches (always safe to regenerate) from project `node_modules` and venvs (safe to delete, but a project needs a reinstall afterwards).

- `Bash` — Show disk usage and largest home caches
- `Bash` — Size home caches and tool directories

Now the project-level `node_modules` and virtual environments, plus some system-level space hogs:

- `Bash` — Find node_modules folders and Python venvs with sizes
- `Bash` — Check snap, system caches, trash, Downloads sizes
- `Bash` — Inspect snap code, bun, nvm, playwright, venv manifests
- `Bash` — Size snap code revisions; find unreferenced VS Code extensions
- `Bash` — Delete pip/npm/bun/playwright caches, old extensions, old snap revision
- `Bash` — Freeze then delete venvs; delete stale node_modules

## Final reply

I freed about **32 GB**: the disk went from 769 MB free to **33 GB free**.

**Caches (about 15 GB), all rebuilt automatically when needed:**
- pip cache: 4.3 GB
- npm cache: 2.5 GB
- Bun's download cache: 1.4 GB
- An old copy of VS Code's snap data from the previous revision: 4.2 GB
- Old Playwright browsers: about 1.3 GB. I kept the one `zeroshot` uses.
- Five superseded VS Code extension versions: 1.2 GB
- Smaller tool caches: about 1.3 GB, including kagglehub (471 MB of downloaded datasets), convex, cpptools, electron and node-gyp.

**Project environments (about 17 GB):**
- **5 Python venvs, about 14 GB.** The largest was NAB-Preg-AI at 6.5 GB. Before deleting each one, I saved its exact package list to `~/venv-freezes/<project>.txt`. To rebuild one: `python -m venv .venv && .venv/bin/pip install -r ~/venv-freezes/<name>.txt` (or use the project's own `requirements.txt`).
- **`node_modules` in 8 projects untouched for over a month, about 3.2 GB:** NAB frontend, stride, LocalPDF_Studio, lsh26, codex-meetup (front and back), Krishok_uiu and fin_fraud frontend. Run `npm install` in any of them to bring it back.

**What I left alone:**
- `zeroshot` and your portfolio site, because they're recent.
- Tool installs (opencode, cursor-agent, nvm's Node versions) and VS Code's active extensions.
- `~/Study/CSE`. It looks like a Python environment but holds your study files.
- `~/Downloads` (3.2 GB). It's personal files, not cache; have a look if you want more room.

**Another ~20 GB needs your password,** so run this yourself. The first line removes the disabled old snap revisions:
```
! snap list --all | awk '/disabled/{print $1, $3}' | while read n r; do sudo snap remove "$n" --revision="$r"; done
! sudo apt-get clean && sudo journalctl --vacuum-size=100M
```
