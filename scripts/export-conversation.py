"""Exports the Claude Code session that built Jhuri into docs/conversation/ as readable Markdown.

Usage: python3 scripts/export-conversation.py <session.jsonl>
For each user prompt it writes the prompt, Claude's narration, a one-line-per-action log
(tool descriptions only, never raw outputs) and Claude's final reply. Secrets and local paths are redacted.
"""
import json
import re
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "docs" / "conversation"

REDACT = [
    (re.compile(r"AIza[0-9A-Za-z_\-]{20,}"), "<gemini-key>"),
    (re.compile(r"gsk_[0-9A-Za-z]{20,}"), "<groq-key>"),
    (re.compile(r"sk-or-v1-[0-9a-f]{10,}"), "<openrouter-key>"),
    (re.compile(r"eyJ[0-9A-Za-z_\-]{10,}\.[0-9A-Za-z_\-.]+"), "<jwt>"),
    (re.compile(r"postgres(ql)?://[^\s'\"`]+"), "<database-url>"),
    (re.compile(r"\b[a-z]{20}\.supabase\.co"), "<project>.supabase.co"),
    (re.compile(r"postgres\.[a-z]{20}"), "postgres.<project>"),
    (re.compile(r"user_code=[A-Z0-9\-]+"), "user_code=<expired>"),
    (re.compile(r"\b[0-9a-f]{64}\b"), "<secret>"),
    (re.compile(r"[\w.+-]+@gmail\.com"), "<email>"),
    (re.compile(r"/tmp/claude-\d+/[^\s)`'\"]+"), "<scratchpad>"),
    (re.compile(r"/home/[a-z0-9_]+"), "~"),
    # names of the author's other, unrelated local projects
    (re.compile(r"NAB-Preg-AI[\w-]*|ScrollSense|\bstride\b|LocalPDF_Studio|Krishok_uiu|lsh26[\w-]*|codex-meetup|fin_fraud|facial_emotion_recognition|remove-watermark"), "<other project>"),
]

# Turns unrelated to the project (local machine housekeeping) are left out of the public log.
SKIP_PROMPTS = ("scan across my computer", "<bash-input> snap list", "The disk-cleanup entry")

SYSTEM_PREFIXES = ("<task-notification>", "<bash-stdout>", "<system-reminder>")


def redact(s: str) -> str:
    for rx, rep in REDACT:
        s = rx.sub(rep, s)
    return s


def tool_line(block: dict) -> str:
    name, inp = block.get("name", ""), block.get("input", {}) or {}
    if inp.get("description"):
        return f"`{name}` — {inp['description']}"
    if name in ("Write", "Edit", "Read") and inp.get("file_path"):
        return f"`{name}` {inp['file_path'].split('zeroshot/')[-1]}"
    if name == "Artifact" or name == "ToolSearch":
        return f"`{name}`"
    if name == "TaskStop":
        return "`TaskStop` — stopped a background task"
    return f"`{name}`"


def main(path: str):
    records = [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]
    turns, cur = [], None
    for d in records:
        msg = d.get("message") or {}
        content = msg.get("content")
        if d.get("type") == "user" and isinstance(content, str):
            text = content.strip()
            if text.startswith(SYSTEM_PREFIXES):
                if cur:
                    kind = "background task finished" if "task-notification" in text else "command output"
                    cur["events"].append(("system", f"_System event: {kind}._"))
                continue
            cur = {"time": d.get("timestamp", ""), "prompt": text, "events": []}
            if not text.startswith(SKIP_PROMPTS):
                turns.append(cur)
        elif d.get("type") == "assistant" and cur and isinstance(content, list):
            for b in content:
                if b.get("type") == "text" and b.get("text", "").strip():
                    cur["events"].append(("text", b["text"].strip()))
                elif b.get("type") == "tool_use":
                    cur["events"].append(("tool", tool_line(b)))

    OUT.mkdir(parents=True, exist_ok=True)
    index = ["# Build conversation", "",
             "Every prompt given to Claude Code while building Jhuri, with Claude's narration, the actions it took and its final reply.",
             "Generated from the session log by `scripts/export-conversation.py`; credentials, project identifiers and local paths are redacted.",
             "Tool outputs are omitted — each action is one line. The full master prompt is in [`docs/MASTER_PROMPT.md`](../MASTER_PROMPT.md).",
             "The newest turn's final reply appears the next time the export is run.", "",
             "| # | When (UTC) | Prompt | Actions |", "|---|---|---|---|"]
    for i, t in enumerate(turns, 1):
        prompt = t["prompt"]
        if "<pasted_content" in prompt:
            title, body = "Master prompt: build Jhuri", "_The user pasted the full master prompt — see [`docs/MASTER_PROMPT.md`](../MASTER_PROMPT.md)._"
        elif prompt.startswith("<bash-input>"):
            cmd = re.sub(r"</?bash-input>", "", prompt).strip()
            title, body = "Ran a sudo command via `!`", f"The user ran this from the prompt with `!`:\n\n```bash\n{cmd}\n```"
        else:
            title = prompt.splitlines()[0][:70] + ("…" if len(prompt) > 70 else "")
            body = "\n".join("> " + l for l in prompt.splitlines())
        texts = [e for e in t["events"] if e[0] == "text"]
        final = texts[-1][1] if texts else "_(no reply text)_"
        lines = [f"# {i}. {title}", "", f"_{t['time'][:16].replace('T', ' ')} UTC_", "", "## Prompt", "", body, "", "## What Claude did", ""]
        for kind, val in t["events"][:-1] if texts and t["events"][-1] == texts[-1] else t["events"]:
            lines.append(f"- {val}" if kind == "tool" else ("" if kind == "system" else "") + f"\n{val}\n" if kind != "tool" else "")
        lines += ["", "## Final reply", "", final, ""]
        slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:50]
        name = f"{i:02d}-{slug}.md"
        (OUT / name).write_text(redact("\n".join(l for l in lines if l is not None)), encoding="utf-8")
        tools = sum(1 for e in t["events"] if e[0] == "tool")
        index.append(f"| {i} | {t['time'][:16].replace('T', ' ')} | [{redact(title).replace('|', '/')}]({name}) | {tools} |")
    (OUT / "README.md").write_text("\n".join(index) + "\n", encoding="utf-8")
    print(f"wrote {len(turns)} turns to {OUT}")


if __name__ == "__main__":
    main(sys.argv[1])
