#!/usr/bin/env python3
"""Builds docs/explainer.html from the real files in this repository.

Run from the repository root:  python3 -I packages/onto/docs/build-explainer.py
Every code block and every output in the page is read from a file: the
ontology, its lowered Vibe, the server, the recorded changes and the evidence.
"""
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DOCS = ROOT / "packages/onto/docs"
ONTO = (ROOT / "packages/contracts/src/ontology/t3code.onto").read_text().split("\n")
VIBE = (ROOT / "packages/contracts/src/ontology/t3code.onto.vibe").read_text().split("\n")
ORCH = (ROOT / "apps/server/src/orchestration-v2/Orchestrator.vibe").read_text().split("\n")
RRS = (ROOT / "apps/server/src/orchestration-v2/RuntimeRequestService.vibe").read_text().split("\n")
DESC = json.loads((DOCS / "t3code-ontology.json").read_text())

KEYWORDS = (
    "object|shape|link|lifecycle|action|derive|event|carries|in|backed by|is|key|from|to|via|forward|reverse|states|initial|terminal|"
    "stay|by|when|says|refuse|missing|invalid|input|given|sets|emits|command|on|of|new|export|type|function|const|return|"
    "if|match|import|interface|schema|readonly|undefined|null|as"
)
TOKEN = re.compile(
    r"(?P<c>//.*$)|(?P<s>\"(?:[^\"\\]|\\.)*\"|`(?:[^`\\]|\\.)*`)|(?P<k>\b(?:" + KEYWORDS + r")\b)|(?P<t>\b[A-Z][A-Za-z0-9_]*\b)|(?P<o>->|\$ .*$)"
)


def color(line: str) -> str:
    out, last = [], 0
    for found in TOKEN.finditer(line):
        out.append(html.escape(line[last:found.start()]))
        kind = found.lastgroup
        out.append(f'<span class="{kind}">{html.escape(found.group())}</span>')
        last = found.end()
    out.append(html.escape(line[last:]))
    return "".join(out)


def code(lines, label="", plain=False, wrap=False) -> str:
    body = "\n".join(html.escape(line) if plain else color(line) for line in lines)
    head = f'<div class="label">{html.escape(label)}</div>' if label else ""
    return f'<figure class="code">{head}<pre class="{"wrap" if wrap else ""}"><code>{body}</code></pre></figure>'


def block(lines, start_text):
    """The declaration that starts with `start_text`, through its closing brace, with its first line number."""
    start = next(i for i, line in enumerate(lines) if line.startswith(start_text))
    end = next(i for i in range(start, len(lines)) if lines[i].strip() == "}")
    return start, lines[start:end + 1]


def lowered(start, count, squeeze=True):
    """The lowered lines for a declaration, long lines split at `; ` so they can be read."""
    out = []
    for line in VIBE[start:start + count]:
        if squeeze and line.strip() == "":
            continue
        parts = re.split(r"; (?=export |type |function |const )", line)
        out.extend(parts)
    return out


def split_statements(line):
    """One long lowered line as readable lines: breaks inside the body at `{ `, `; ` and ` }`."""
    line = re.sub(r"\{ return match \(state\) \{ ", "{ return match (state) {\n  ", line)
    line = re.sub(r"; when ", ";\n  when ", line)
    line = re.sub(r"; \} \}$", ";\n} }", line)
    line = re.sub(r"\) \{ if \(", ") {\n  if (", line)
    line = re.sub(r"; (const|if|return) ", r";\n  \1 ", line)
    line = re.sub(r" \?\? ", "\n    ?? ", line)
    line = re.sub(r" \}$", "\n}", line) if "\n  if (" in line else line
    return line.split("\n")


def shorten(lines, keep, width=150, what="declarations like these"):
    """The first `keep` lines, each cut at `width`, then one line that says how many follow."""
    out = [line if len(line) <= width else line[:width].rstrip() + " …" for line in lines[:keep]]
    if len(lines) > keep:
        out.append(f"// … and {len(lines) - keep} more {what}")
    return out


def cut(lines, width=150):
    return [line if len(line) <= width else line[:width].rstrip() + " …" for line in lines]


def statement(start_text):
    """One lowered statement that starts with `start_text`, wherever on its line it sits, wrapped at its parameters."""
    for line in VIBE:
        at = line.find(start_text)
        if at == -1:
            continue
        end = re.search(r"; (?=export |type |function |const )", line[at:])
        text = line[at:at + end.start()] if end else line[at:]
        text = text.replace("(allowed: ", "(\n  allowed: ").replace(", change: ", ",\n  change: ").replace(", made: ", ",\n  made: ")
        text = text.replace(", envelope: Env): ", ",\n  envelope: Env,\n): ").replace(" { return Onto.event(", " {\n  return Onto.event(")
        text = re.sub(r"\) \}$", ")\n}", text)
        return text.split("\n")
    raise SystemExit(f"no lowered statement starts with {start_text}")


def around(lines, needle, before, after):
    at = next(i for i, line in enumerate(lines) if needle in line)
    return at, lines[at - before:at + after]


def evidence(name):
    return (DOCS / name).read_text().rstrip("\n").split("\n")


def fenced(markdown_file):
    """The text blocks of a recorded change, in order."""
    text = (DOCS / "changes" / markdown_file).read_text()
    return [part.strip("\n").split("\n") for part in re.findall(r"```text\n(.*?)```", text, re.S)]


# --- the diagram ----------------------------------------------------------------

GRID = {
    "Project": (0, 0), "Thread": (1, 0), "Subagent": (2, 0), "TurnItem": (3, 0),
    "Message": (0, 1), "Run": (1, 1), "ProviderThread": (2, 1), "ProviderSession": (3, 1),
    "Checkpoint": (0, 2), "RunAttempt": (1, 2), "ProviderTurn": (2, 2), "RuntimeRequest": (3, 2),
    "CheckpointScope": (0, 3), "ExecutionNode": (1, 3),
}
W, GAP_X, GAP_Y, ROW = 214, 118, 64, 15


def verb(action, obj):
    words = re.findall(r"[A-Z][a-z]+", action)
    drop = set(re.findall(r"[A-Z][a-z]+", obj)) | {"To", "Runtime", "Request", "Provider", "Session"}
    kept = [w for w in words if w not in drop] or words[:1]
    return " ".join(kept).lower()


def diagram():
    rows = {}
    for obj in DESC["objects"]:
        life = next((l for l in DESC["lifecycles"] if l["object"] == obj["name"]), None)
        lines = []
        if life:
            lines.append(("state", " → ".join(life["states"][:3]) + (" …" if len(life["states"]) > 3 else "")))
        verbs = []
        for action in obj["actions"]:
            v = verb(action, obj["name"])
            if v not in verbs:
                verbs.append(v)
        text = ""
        for v in verbs:
            if len(text) + len(v) > 30:
                lines.append(("verb", text.rstrip(" ·")))
                text = ""
            text += v + " · "
        if text:
            lines.append(("verb", text.rstrip(" ·")))
        # A box shows at most five lines of verbs; the rest are counted.
        shown = [line for line in lines if line[0] == "verb"][:5]
        if len([line for line in lines if line[0] == "verb"]) > 5:
            named = sum(len(line[1].split(" · ")) for line in shown)
            lines = [line for line in lines if line[0] != "verb"] + shown + [("verb", f"and {len(verbs) - named} more actions")]
        rows[obj["name"]] = lines
    heights = {name: 36 + len(lines) * ROW + (8 if lines else 0) for name, lines in rows.items()}
    row_height = {r: max(heights[n] for n, (_, rr) in GRID.items() if rr == r) for r in range(4)}
    row_y, y = {}, 16
    for r in range(4):
        row_y[r] = y
        y += row_height[r] + GAP_Y
    box = {n: (16 + c * (W + GAP_X), row_y[r], heights[n]) for n, (c, r) in GRID.items()}
    width, height = 32 + 4 * W + 3 * GAP_X, y - GAP_Y + 16
    out = [f'<svg viewBox="0 0 {width} {height}" role="img" aria-label="The T3 Code ontology: 14 objects and the links between them" xmlns="http://www.w3.org/2000/svg">']
    labels = []
    seen = {}
    for link in DESC["links"]:
        a, b = link["from"], link["to"]
        (ax, ay, ah), (bx, by, bh) = box[a], box[b]
        (ac, ar), (bc, br) = GRID[a], GRID[b]
        pair = tuple(sorted([a, b]))
        shift = seen.get(pair, 0) * 22
        seen[pair] = seen.get(pair, 0) + 1
        if a == b:
            x, yy = ax + W, ay + ah / 2
            d = f"M {x} {yy - 10} C {x + 46} {yy - 26}, {x + 46} {yy + 26}, {x} {yy + 10}"
            lx, ly = x + 40, yy + 4
        elif ar == br and abs(ac - bc) == 1:
            x1, x2 = (ax, bx + W) if ac > bc else (ax + W, bx)
            yy = max(ay, by) + 24 + shift
            d = f"M {x1} {yy} L {x2} {yy}"
            lx, ly = (x1 + x2) / 2, yy - 6
        elif ac == bc and abs(ar - br) == 1:
            y1, y2 = (ay, by + bh) if ar > br else (ay + ah, by)
            x = ax + W / 2
            d = f"M {x} {y1} L {x} {y2}"
            lx, ly = x, (y1 + y2) / 2 + 4
        elif ac == bc:
            x = ax - 30
            y1, y2 = ay + ah / 2, by + bh / 2
            d = f"M {ax} {y1} C {x - 26} {y1}, {x - 26} {y2}, {bx} {y2}"
            lx, ly = x - 6, (y1 + y2) / 2
        elif abs(ac - bc) == 1 and abs(ar - br) == 1:
            x1 = ax if bc < ac else ax + W
            x2 = bx + W if bc < ac else bx
            y1 = ay + 20 if br < ar else ay + ah - 20
            y2 = by + bh - 16 if br < ar else by + 16
            d = f"M {x1} {y1} L {x2} {y2}"
            lx, ly = (x1 + x2) / 2, (y1 + y2) / 2 - 5
        else:
            x1, y1 = ax + W / 2, (ay + ah if br > ar else ay)
            gap = row_y[max(ar, br)] - GAP_Y / 2 if abs(ar - br) == 1 else by + bh / 2
            x2 = bx + W if bc < ac else bx
            y2 = by + 18 if abs(ar - br) == 1 and br > ar else by + bh / 2
            if abs(ar - br) == 1 and br < ar:
                y2 = by + bh - 18
            d = f"M {x1} {y1} L {x1} {gap} L {x2 + (30 if bc < ac else -30)} {gap} L {x2} {y2}" if gap != y2 else f"M {x1} {y1} L {x1} {gap} L {x2} {y2}"
            lx, ly = (x1 + x2) / 2, gap - 6
        out.append(f'<path class="edge" d="{d}"/>')
        labels.append(f'<text class="edge-label" x="{lx:.0f}" y="{ly:.0f}" text-anchor="middle">{html.escape(link["forward"]["reads"])}</text>')
    for name, (x, yy, h) in box.items():
        out.append(f'<rect class="box" x="{x}" y="{yy}" width="{W}" height="{h}" rx="9"/>')
        out.append(f'<text class="box-name" x="{x + 13}" y="{yy + 24}">{name}</text>')
        for index, (kind, text) in enumerate(rows[name]):
            out.append(f'<text class="box-{kind}" x="{x + 13}" y="{yy + 44 + index * ROW}">{html.escape(text)}</text>')
    out.extend(labels)
    out.append("</svg>")
    return "\n".join(out)


# --- the pieces -------------------------------------------------------------------

obj_start, obj_src = block(ONTO, "object RuntimeRequest ")
life_start, life_src = block(ONTO, "lifecycle RuntimeRequestStatus ")
act_start, act_src = block(ONTO, "action RespondToRuntimeRequest ")
link_start, link_src = block(ONTO, "link RunThread ")
shape_start, shape_src = block(ONTO, "shape InThread ")
derive_line = next(i for i, line in enumerate(ONTO) if line.startswith("derive presence on Thread"))
cp_line = next(i for i, line in enumerate(ONTO) if line.startswith("object Checkpoint backed by"))

life_low = []
for part in lowered(life_start, 1):
    life_low.extend(split_statements(part))
act_low = []
for part in lowered(act_start, len(act_src)):
    act_low.extend(split_statements(part) if part.startswith("export function decide") else [part])

use_at = next(i for i, line in enumerate(ORCH) if "Ontology.decideRespondToRuntimeRequest" in line)
use_src = ORCH[use_at:use_at + 9]
deliver_at = next(i for i, line in enumerate(RRS) if "Ontology.decideDeliverRuntimeRequestResponse" in line)
deliver_src = RRS[deliver_at - 1:deliver_at + 14]

event_line = next(i for i, line in enumerate(ONTO) if line.startswith("event RunUpdated "))
cancel_start, cancel_src = block(ONTO, "action CancelQueuedRun ")
thread_at, thread_src = around(ORCH, "Ontology.decideThreadCommand(thread, command)", 0, 8)
built_at, built_src = around(ORCH, "// The ontology names the event each thread command builds.", 0, 7)
RECOVERY = (ROOT / "apps/server/src/orchestration-v2/ProviderRuntimeRecoveryService.vibe").read_text().split("\n")
AUDIT = (ROOT / "apps/server/src/ontology/audit.vibe").read_text().split("\n")
audit_at, audit_src = around(AUDIT, 'case "run.created":', 0, 9)
run_life_start, run_life_src = block(ONTO, "lifecycle RunStatus ")
session_life_start, session_life_src = block(ONTO, "lifecycle ProviderSessionStatus ")
commands = sorted({a["command"] for a in DESC["actions"] if a["command"]})
builders = [a["name"] for a in DESC["actions"] if a["builds"]]
c1 = fenced("01-add-a-refusal-cause.md")
c4 = evidence("evidence/undeclared-set.txt")
c5 = fenced("05-add-a-command.md")
c2 = fenced("02-add-a-run-state.md")
c3 = fenced("03-add-an-action.md")

respond = next(a for a in DESC["actions"] if a["name"] == "RespondToRuntimeRequest")
respond_json = json.dumps(respond, indent=2).split("\n")
counts = {k: len(DESC[k]) for k in ["objects", "links", "lifecycles", "actions", "derived", "shapes", "events"]}

import re

SOURCES = sorted(
    str(path.relative_to(ROOT))
    for top in ["apps", "packages", "infra"]
    for path in (ROOT / top).rglob("*.onto")
    if "node_modules" not in path.parts and "evidence" not in path.parts and "examples" not in path.parts
)
FORMS = ["object", "variant", "shape", "link", "lifecycle", "action", "derive", "event", "role", "use", "storage", "projection", "translate", "provider", "wire", "screen"]


def forms_of(source):
    text = (ROOT / source).read_text()
    found = re.findall(r"^(?:export )?(" + "|".join(FORMS) + r") ", text, re.M)
    return {form: found.count(form) for form in FORMS}


PER_SOURCE = {source: forms_of(source) for source in SOURCES}
TOTAL = {form: sum(counted[form] for counted in PER_SOURCE.values()) for form in FORMS}


def src(source):
    return (ROOT / source).read_text().split("\n")


def changed(name, keep):
    """The changed lines of a recorded diff: what was removed and what replaced it."""
    lines = [line for line in evidence(name) if line.startswith(("-", "+", "@@")) and not line.startswith(("+++", "---"))]
    return lines if len(lines) <= keep else lines[:keep] + [f"… ({len(lines) - keep} more changed lines in the file)"]


def source_rows():
    rows = []
    for source in SOURCES:
        counted = PER_SOURCE[source]
        said = ", ".join(f"{count} {form}{'' if count == 1 else 's'}" for form, count in counted.items() if count > 0)
        rows.append(f"<tr><td><code>{html.escape(source)}</code></td><td>{said}</td></tr>")
    return "".join(rows)


AREA_FILES = [s for s in SOURCES if s.startswith("apps/server/src/") and s.split("/")[3] in ("auth", "guest", "peer", "project", "preview", "scheduledTasks") or s.endswith("outbox.onto")]
HAND_RUN_EVENTS = sorted(
    f"{path.name}"
    for path in (ROOT / "apps/server/src").rglob("*.vibe")
    if "test" not in path.name and not path.name.endswith(".onto.vibe")
    for line in path.read_text().split("\n")
    if 'type: "run.updated"' in line and "ontology" not in str(path.parent)
)
ORCH_TEXT = "\n".join(ORCH)
EMIT_SITES = len(re.findall(r"Ontology\.emit[A-Z]", ORCH_TEXT)) + ORCH_TEXT.count("cancelledRun(")
DECIDED = (ROOT / "apps/server/src/ontology/decided.vibe").read_text().split("\n")
hold_start, hold_src = block(ONTO, "action HoldQueuedRun ")

CSS = """
:root { --bg:#fbfaf7; --fg:#1d1c1a; --muted:#6b675f; --line:#e2ded4; --panel:#f3f0e8; --accent:#b4452c; --k:#8a3ea8; --s:#2f7d4f; --t:#1f6fb2; --c:#8b877d; --o:#b4452c; }
@media (prefers-color-scheme: dark) { :root { --bg:#16161a; --fg:#ecebe6; --muted:#a09c93; --line:#2e2e36; --panel:#1f1f26; --accent:#ff8a6b; --k:#d49bf0; --s:#8fd6a8; --t:#8cc4f5; --c:#7f7c75; --o:#ff8a6b; } }
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin:0; background:var(--bg); color:var(--fg); font:18px/1.65 ui-serif, Georgia, "Iowan Old Style", serif; }
main { max-width: 46rem; margin: 0 auto; padding: 3.5rem 1.25rem 6rem; }
h1 { font: 700 2.4rem/1.15 ui-sans-serif, system-ui, sans-serif; letter-spacing:-0.02em; margin:0 0 .6rem; }
h2 { font: 700 1.55rem/1.25 ui-sans-serif, system-ui, sans-serif; letter-spacing:-0.01em; margin:4.2rem 0 1rem; padding-top:1.2rem; border-top:1px solid var(--line); }
h3 { font: 650 1.12rem/1.3 ui-sans-serif, system-ui, sans-serif; margin:2.4rem 0 .6rem; }
p { margin: 0 0 1.05rem; }
.lede { font-size:1.2rem; color:var(--muted); margin-bottom:2.2rem; }
a { color: var(--accent); }
code { font: 0.86em/1.5 ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
p code, li code, td code { background:var(--panel); padding:.08em .32em; border-radius:4px; }
figure.code { margin: 1.1rem 0 1.6rem; border:1px solid var(--line); border-radius:10px; background:var(--panel); overflow:hidden; }
figure.code .label { font: 600 .72rem/1 ui-sans-serif, system-ui, sans-serif; letter-spacing:.06em; text-transform:uppercase; color:var(--muted); padding:.7rem 1rem .55rem; border-bottom:1px solid var(--line); }
pre { margin:0; padding:.9rem 1rem; overflow-x:auto; font-size:.8rem; line-height:1.6; }
pre.wrap { white-space: pre-wrap; overflow-wrap: anywhere; }
.k { color:var(--k); } .s { color:var(--s); } .t { color:var(--t); } .c { color:var(--c); font-style:italic; } .o { color:var(--o); }
.wide { margin: 1.4rem calc(50% - min(50vw - 1rem, 37rem)); }
.diagram { border:1px solid var(--line); border-radius:12px; background:var(--panel); padding:.6rem; overflow-x:auto; }
.diagram svg { display:block; min-width: 880px; width:100%; height:auto; font-family: ui-sans-serif, system-ui, sans-serif; }
.box { fill:var(--bg); stroke:var(--fg); stroke-opacity:.45; }
.box-name { font-weight:700; font-size:14.5px; fill:var(--fg); }
.box-state { font-size:10.5px; fill:var(--t); }
.box-verb { font-size:11px; fill:var(--accent); }
.edge { fill:none; stroke:var(--fg); stroke-opacity:.38; stroke-width:1.3; }
.edge-label { font-size:10.5px; fill:var(--muted); paint-order:stroke; stroke:var(--panel); stroke-width:5px; stroke-linejoin:round; }
.legend { font: .82rem/1.5 ui-sans-serif, system-ui, sans-serif; color:var(--muted); margin-top:.6rem; }
.legend b.verb { color:var(--accent); } .legend b.state { color:var(--t); }
ol.five { padding-left:1.3rem; } ol.five li { margin-bottom:.55rem; }
table { border-collapse:collapse; width:100%; font: .86rem/1.45 ui-sans-serif, system-ui, sans-serif; margin:1rem 0 1.6rem; }
th, td { text-align:left; vertical-align:top; padding:.5rem .6rem; border-bottom:1px solid var(--line); }
th { color:var(--muted); font-weight:600; }
.numbers { display:grid; grid-template-columns:repeat(auto-fit,minmax(7rem,1fr)); gap:.7rem; margin:1.4rem 0 2rem; }
.numbers div { border:1px solid var(--line); border-radius:10px; padding:.8rem .9rem; background:var(--panel); font: .8rem/1.3 ui-sans-serif, system-ui, sans-serif; color:var(--muted); }
.numbers b { display:block; font-size:1.7rem; color:var(--fg); font-variant-numeric: tabular-nums; }
.step { font: 600 .78rem/1 ui-sans-serif, system-ui, sans-serif; letter-spacing:.06em; text-transform:uppercase; color:var(--accent); margin:2rem 0 .5rem; }
footer { margin-top:4rem; color:var(--muted); font: .8rem/1.5 ui-sans-serif, system-ui, sans-serif; }
@media (max-width: 40rem) { body { font-size:17px; } h1 { font-size:1.9rem; } pre { font-size:.74rem; } }
"""

parts = []
add = parts.append

add(f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>onto: the T3 Code ontology, explained</title><style>{CSS}</style></head><body><main>
<h1>T3 Code now has an ontology, and a language to write it in</h1>
<p class="lede">The language is called <b>onto</b>. Its files end in <code>.onto</code>. It is Vibe plus a small set of declarations. This page shows what it is, what T3 Code looks like written in it, and what each part of the app now gets from it: the server, the providers, storage, the contracts, the web app, desktop and mobile. Every piece of code and every output below is copied from the repository or from a command that was run.</p>

<h2>Try it in two minutes</h2>
<p>Six commands, from the repository root, after <code>pnpm install</code>. <code>onto</code> is short for <code>node packages/onto/bin/onto.mjs</code>. This is what each one printed.</p>
<p><b>1. Is everything sound?</b> <code>check --all</code> finds every <code>.onto</code> file in the repository and applies every rule. <code>check</code> on one file also counts what it found.<br>
<b>2. May I do this now?</b> <code>can</code> answers for one action and one state. It exits with code 2 when the answer is no.<br>
<b>3. What is this?</b> <code>explain</code> says one declaration in sentences.<br>
<b>4. Is the generated code current?</b> <code>compile --all</code> writes the Vibe beside each source, and only when it changed.</p>
{code(evidence("evidence/try.txt"), "packages/onto/docs/evidence/try.txt", plain=True, wrap=True)}

<h2>What an ontology is</h2>
<ol class="five">
<li>An ontology is a written list of the things your business has, how they connect, and what is allowed to happen to them.</li>
<li>A thing is an <b>object</b> (a thread, a run, a request for approval), and a connection is a <b>link</b> (a run belongs to a thread).</li>
<li>Nothing changes except through an <b>action</b>, and every action says who may do it and when it is allowed.</li>
<li>Palantir built its company on this idea: put that list in one place, and make every screen, every program and every AI agent read the same list.</li>
<li>Then a person and an agent see the same things and are held to the same rules, and a rule changed in one place changes everywhere.</li>
</ol>
<p>Before this work, T3 Code's rules lived in <code>if</code> statements spread through a 13,000-line file called <code>Orchestrator.vibe</code>. Now every command the server accepts is declared in one file, with who may send it and when it is valid, and the server asks that file.</p>
<p>The whole app, counted from the {len(SOURCES)} <code>.onto</code> files in the repository:</p>
<div class="numbers">
<div><b>{len(SOURCES)}</b>ontology files</div><div><b>{TOTAL['object'] + TOTAL['variant']}</b>objects</div><div><b>{TOTAL['link']}</b>links</div><div><b>{TOTAL['lifecycle']}</b>lifecycles</div><div><b>{TOTAL['action']}</b>actions</div><div><b>{TOTAL['event']}</b>events</div><div><b>{TOTAL['wire']}</b>wire types</div><div><b>{TOTAL['storage']}</b>tables</div><div><b>{TOTAL['provider']}</b>providers</div><div><b>{TOTAL['screen']}</b>screens</div>
</div>
<p>The shared core, <code>packages/contracts/src/ontology/t3code.onto</code>, is the file every app reads. It alone holds {counts['objects']} objects, {counts['links']} links, {counts['lifecycles']} lifecycles, {counts['actions']} actions, {counts['events']} events and all {len(commands)} of the server's 67 commands.</p>

<h2>The T3 Code ontology</h2>
<p>Each box is an object. Each line is a link, labeled the way you read it from the first object to the second. The words in <span style="color:var(--accent)">red</span> are the actions that change that object. The line in <span style="color:var(--t)">blue</span> is the start of its lifecycle: the states it moves through.</p>
<div class="wide"><div class="diagram">{diagram()}</div>
<p class="legend">Drawn from <code>packages/onto/docs/t3code-ontology.json</code>, which <code>onto describe</code> writes. A <b>Run</b> is one user message being answered. A <b>RuntimeRequest</b> is the provider stopping to ask for approval or to ask a question. A <b>ProviderSession</b> is one running Codex, Claude or OpenCode process.</p></div>
<p>T3 Code has no object called "turn", "approval" or "question". The code's own names are used: a turn is a <b>Run</b>, and an approval and a question are both a <b>RuntimeRequest</b>, told apart by its <code>kind</code>. The full list, with the file and line each thing comes from, is in <code>packages/onto/docs/t3code-ontology.md</code>.</p>

<h2>One object, start to finish: RuntimeRequest</h2>
<p>When Codex wants to run a command, it stops and asks. That ask is a RuntimeRequest. Here is its whole life in three steps.</p>
<p class="step">Step 1. You declare it</p>
<p>This is the real declaration, from <code>packages/contracts/src/ontology/t3code.onto</code>, line {obj_start + 1}. <code>backed by</code> points at the type the server already uses. <code>key</code> marks the property that identifies one request.</p>
{code(obj_src, f"t3code.onto, line {obj_start + 1}")}
<p>Its lifecycle says which states exist and which action causes each move. A request starts <code>pending</code>. Three things can end it.</p>
{code(life_src, f"t3code.onto, line {life_start + 1}")}
<p>The action says who may answer, what they send, and when the answer is refused. Each <code>refuse</code> line carries the message the user sees.</p>
{code(act_src, f"t3code.onto, line {act_start + 1}", wrap=True)}
<p class="step">Step 2. The compiler turns it into Vibe</p>
<p>Run <code>onto compile</code>. Each line becomes typed Vibe on the same line number. The object becomes a set of checks against the real type: if someone renames <code>resolvedAt</code> in the contract, the build fails on that line of the <code>.onto</code> file. Here are the first four of them.</p>
{code(shorten(lowered(obj_start, len(obj_src)), 4, 130), f"t3code.onto.vibe, from line {obj_start + 1}")}
<p>The action becomes a <b>decider</b>: a function that takes the request and the answer and returns either "allowed, here is what to change and emit" or "refused, here is why". Long lines are cut with <code>…</code> here; the file has them whole.</p>
{code(shorten(act_low, 12, 140, what="lines"), f"t3code.onto.vibe, lines {act_start + 1} to {act_start + len(act_src)}")}
<p class="step">Step 3. The server uses it</p>
<p>This is what the server did before, in <code>Orchestrator.vibe</code>: four hand-written checks, 36 lines.</p>
{code(evidence("evidence/respond-before.vibe.txt"), "Orchestrator.vibe before (branch vibe-alpha)")}
<p>This is what it does now, at line {use_at + 1}. One call. The messages are the same ones, word for word, because they now live in the ontology.</p>
{code(use_src, f"Orchestrator.vibe now, line {use_at + 1}")}
<p>The second place that guarded a request, <code>RuntimeRequestService.vibe</code>, uses a decider too. Note the <code>match</code> with no default: it comes back in change 1 below.</p>
{code(deliver_src, f"RuntimeRequestService.vibe now, line {deliver_at}")}

<h2>Threads: 29 commands, one decider</h2>
<p>A thread can be archived, settled, snoozed, pinned, reordered, renamed, linked to a pull request, shared with a guest, and more. That is 29 commands. Each used to be guarded by hand. This is part of what the server did before: a list of command names typed out, an <code>if</code> for each rule, then a second list that named the event for every command.</p>
{code(shorten(evidence("evidence/thread-commands-before.vibe.txt"), 24, what="lines"), f"Orchestrator.vibe before: {len(evidence('evidence/thread-commands-before.vibe.txt'))} lines, the first 24 shown")}
<p>Now each command is an action in the ontology. This is one of them. It says that pinning is for live threads, and what an archived thread is told.</p>
{code(block(ONTO, "action PinThread ")[1], "t3code.onto", wrap=True)}
<p>The compiler writes one decider for all of them, chosen by the command's type. The server calls it once, at line {thread_at + 1}.</p>
{code(thread_src, f"Orchestrator.vibe now, line {thread_at + 1}")}
<p>The event's name comes from the decision too. One command has two possible outcomes, and it is the only one still spelled out.</p>
{code(built_src, f"Orchestrator.vibe now, line {built_at + 1}")}

<h2>Runs and provider sessions</h2>
<p>A <b>run</b> is one message being answered. A <b>provider session</b> is one running Codex or Claude process. Their states change for two different reasons, and the ontology treats the two differently.</p>
<h3>When someone asks: a decider, then an event built from it</h3>
<p>Cancelling a queued message, releasing a prepared run, failing it, retrying it, stopping a run before the provider started, and releasing a session at shutdown all go through a decider. The decider's answer is then the only thing that can build the event. This is the action:</p>
{code(cancel_src, f"t3code.onto, line {cancel_start + 1}")}
<p>This is the function the compiler writes for it. Read its three inputs. It needs the <b>allowed</b> decision, so the check cannot be skipped. <code>status</code> can only be <code>"cancelled"</code>, the state this action moves to. And the change can only touch the properties the action said it <code>sets</code>.</p>
{code(statement("export function emitCancelQueuedRun"), "t3code.onto.vibe (one statement, wrapped for reading)", wrap=True)}
<p>Before and after, in the server:</p>
{code(evidence("evidence/run-events.diff.txt"), "packages/onto/docs/evidence/run-events.diff.txt", plain=True)}
{code(evidence("evidence/session-release.diff.txt"), "packages/onto/docs/evidence/session-release.diff.txt", plain=True)}
<p>{len(builders)} actions have a function like this today.</p>
<h3>Every run event the orchestrator writes is now built this way</h3>
<p>Until this round, <code>Orchestrator.vibe</code> still wrote 22 <code>run.updated</code> events by hand: the queue being held, a run being restarted, a child's results being recorded on its parent. Each is now an action, decided and then built. The file has {EMIT_SITES} such calls. Five actions were missing and were declared for it. This is one:</p>
{code(hold_src, f"t3code.onto, line {hold_start + 1}")}
<p>One site, before and after. The old code set <code>queuePosition</code>; the action had not said it does. That is one word added to <code>sets</code>, and now it is written down.</p>
{code(evidence("evidence/run-built.diff.txt"), "packages/onto/docs/evidence/run-built.diff.txt", plain=True)}
<p>Two sites handed over a whole run instead of the change. The build stopped on both, at the line:</p>
{code(evidence("evidence/whole-run.txt"), "packages/onto/docs/evidence/whole-run.txt", plain=True, wrap=True)}
<p>When the server moves a run on its own (shutdown, recovery, deleting a thread), there is no command to refuse. Those go through two small helpers that every service shares:</p>
{code(DECIDED, "apps/server/src/ontology/decided.vibe")}
<h3>When a provider reports it: checked against the lifecycle</h3>
<p>Nobody asks a run to finish. Codex finishes, and says so. The server stores what the provider reports. For these, the ontology does not decide; it <b>checks</b>. Every event the server stores passes one place, the event store. There, each run, session, request, checkpoint, thread and subagent event is compared with its lifecycle.</p>
{code(audit_src, f"apps/server/src/ontology/audit.vibe, line {audit_at + 1}")}
<p>A change the lifecycle does not declare is logged with the moves it does declare. It is still stored: the ontology describes the server, it does not overrule a provider.</p>
<p>This check is how the lifecycles were made true. The first version was written from reading the code. Then the server's own tests were run with the check on. This is what it found.</p>
{code(evidence("evidence/moves.txt"), "packages/onto/docs/evidence/moves.txt", plain=True)}
<p>So the run lifecycle below is not a guess. Every line is a move the server makes, with the action that makes it and the reason.</p>
{code(run_life_src, f"t3code.onto, line {run_life_start + 1}", wrap=True)}
{code(session_life_src, f"t3code.onto, line {session_life_start + 1}", wrap=True)}
<p>The project's tests, unmodified, before and after. The whole server suite was run, not a sample.</p>
{code(evidence("evidence/tests.txt"), "packages/onto/docs/evidence/tests.txt", plain=True, wrap=True)}

<h2>The whole app, area by area</h2>
<p>Seven teams of agents took the language to the rest of T3 Code, and added to the language as they went: a refusal now carries the object it refused, an error names the column in the <code>.onto</code> file, and <code>onto fmt</code> formats the Vibe lines too. Each area below shows one real declaration and the code it replaced. The table after them counts, per area, what runs on the ontology and what does not.</p>

<h3>Server commands</h3>
<p>Besides the shared core, seven server areas have their own ontology file: sign-in sessions and pairing links, guest shares, linked peer environments, project clones and worktree setup, the preview tab, scheduled tasks, and the outbox of side effects. A file names the core's objects with <code>use</code> instead of declaring them again.</p>
{code(block(src("apps/server/src/guest/guest.onto"), "lifecycle ")[1], "apps/server/src/guest/guest.onto", wrap=True)}
<p>A <code>role</code> is a new kind of actor. A guest may only run the actions that say <code>by guest</code>.</p>
{code([line for line in src("apps/server/src/guest/guest.onto") if line.startswith("role ")], "apps/server/src/guest/guest.onto", wrap=True)}

<h3>Providers</h3>
<p>Codex, Claude, OpenCode and seven more agents each send the server a stream of events. <code>translate</code> says, once, what each event does to the ontology. <code>provider</code> says which events each agent sends.</p>
{code(shorten(block(src("packages/provider-core/src/server/providers.onto"), "translate ")[1], 9, what="event lines"), "packages/provider-core/src/server/providers.onto", wrap=True)}
{code(block(src("packages/provider-core/src/server/providers.onto"), "provider Codex")[1], "packages/provider-core/src/server/providers.onto", wrap=True)}
<p>What it replaced: the hand-written switch in the event ingestor, one <code>case</code> per event. 205 lines went, 169 came.</p>
{code(changed("evidence/areas/providers.diff.txt", 26), "ProviderEventIngestor.vibe, the first changed lines", plain=True, wrap=True)}

<h3>Storage</h3>
<p><code>storage</code> says which table keeps an object and which column keeps each property. It lowers to the SQL for one row, and a test compares every declared table with what the migrations really build.</p>
{code(block(src("apps/server/src/persistence/persistence.onto"), "storage OrchestrationCommandReceipt ")[1], "apps/server/src/persistence/persistence.onto", wrap=True)}
<p>What it replaced: the hand-written SQL of that repository.</p>
{code(changed("evidence/areas/storage.diff.txt", 30), "OrchestrationCommandReceipts.vibe, the changed lines", plain=True, wrap=True)}
<p><code>projection</code> says which events update a read model. An event nobody handles stops the build.</p>
{code(shorten(block(src("apps/server/src/orchestration-v2/projections.onto"), "projection ")[1], 8, what="event lines"), "apps/server/src/orchestration-v2/projections.onto", wrap=True)}

<h3>Contracts</h3>
<p>A contract is the shape of what crosses the wire between the server and an app. <code>wire</code> writes the shape once, as a type, and the compiler writes the schema.</p>
{code(block(src("packages/contracts/src/orchestrationV2Objects.onto"), "wire OrchestrationV2RuntimeRequest ")[1], "packages/contracts/src/orchestrationV2Objects.onto", wrap=True)}
<p>What it replaced in the contracts package:</p>
{code(changed("evidence/areas/contracts.diff.txt", 26), "orchestrationV2.ts, the changed lines", plain=True, wrap=True)}

<h3>Web screens</h3>
<p>A <code>screen</code> says which objects a screen shows and which actions it offers. A user action that no screen offers is an error, unless the file says why it is left out.</p>
{code(block(src("apps/web/src/ontology/web.onto"), "screen QueuedRuns ")[1], "apps/web/src/ontology/web.onto", wrap=True)}
<p>A button then asks the same decider the server uses. Its tooltip is the ontology's refusal message.</p>
{code(changed("evidence/areas/web.diff.txt", 16), "QueuedRunsControl.vibex, the changed lines", plain=True, wrap=True)}

<h3>Desktop and mobile</h3>
<p>The desktop app's own machinery is declared too: the backend process, how the server is exposed on the network, SSH password prompts, and app updates.</p>
{code(shorten(block(src("apps/desktop/src/backend/backend.onto"), "lifecycle ")[1], 14, what="lines"), "apps/desktop/src/backend/backend.onto", wrap=True)}
{code(changed("evidence/areas/desktop.diff.txt", 16), "DesktopBackendManager.vibe, the changed lines", plain=True, wrap=True)}
<p>A server update has different fields in each state. <code>variant</code> declares an object like that, one <code>case</code> per state.</p>
{code(block(src("packages/client-runtime/src/ontology/serverUpdate.onto"), "variant ")[1], "packages/client-runtime/src/ontology/serverUpdate.onto", wrap=True)}
<p>Mobile asks the shared ontology whether the user may still answer a request, instead of comparing a string:</p>
{code([line for line in evidence("evidence/areas/mobile.diff.txt") if line.startswith("+") and "test" not in line][-7:], "apps/mobile/src/state/runtime-request-response.vibe (new)", plain=True, wrap=True)}

<h3>What runs on the ontology, and what does not</h3>
<table>
<tr><th>Area</th><th>Runs on the ontology</th><th>Does not yet</th></tr>
<tr><td>Server commands</td><td>All 67 commands are declared, and all 67 ask their decider before they change anything. Each one moved in rounds 4 and 5 keeps its old guard in a property test that the decider must match. {sum(1 for a in DESC["actions"] if a.get("given"))} actions take facts the server supplies (<code>given</code>). {EMIT_SITES} run events in the orchestrator and the run events of six services are built by <code>emit</code> or by <code>movedRun</code>, which asks the lifecycle which action makes a computed move.</td><td>Four checks inside handlers are still by hand: two stale continuations of <code>message.dispatch</code> that record a no-op, the "new turn since Stop" check of <code>thread.background-work.settle</code>, which runs after part of the work, and the provider thread, capability, workspace and provider turn checks of <code>checkpoint.rollback</code>. {len(HAND_RUN_EVENTS)} run event is still written by hand: {", ".join(sorted(set(HAND_RUN_EVENTS)))}.</td></tr>
<tr><td>Server areas</td><td>7 files: auth, guest, peer, project, preview, scheduled tasks, outbox. {sum(PER_SOURCE[s]["object"] for s in AREA_FILES)} objects, {sum(PER_SOURCE[s]["lifecycle"] for s in AREA_FILES)} lifecycles, {sum(PER_SOURCE[s]["action"] for s in AREA_FILES)} actions.</td><td>The other directories of <code>apps/server/src</code> have no ontology file.</td></tr>
<tr><td>Providers</td><td>{TOTAL['provider']} providers and 12 event kinds are declared. The ingestor normalizes every provider event through the lowered <code>translateProviderEvent</code>. The session and turn lifecycles are enforced.</td><td>The run moves an event causes are named (<code>causes</code>) and checked at the event store, not decided. The adapters themselves are unchanged.</td></tr>
<tr><td>Storage</td><td>{TOTAL['storage']} tables are declared and checked against the migrations: 25 in <code>persistence.onto</code> and the 18 projection tables. {TOTAL['projection']} projections fold events into read models. 3 modules run the lowered SQL or projection (command receipts, provider session runtime, the projection store).</td><td>The other repositories in <code>persistence/</code> still hold hand-written SQL beside their declared table. Queries a <code>storage</code> cannot state (filtered lists, partial updates) stay hand-written.</td></tr>
<tr><td>Contracts</td><td>{TOTAL['wire']} wire types are written in onto and lowered to schemas.</td><td><code>orchestrationV2.ts</code> still holds 303 hand-written <code>Schema.Struct</code>s. The <code>api</code> form records a surface; it does not build the RPC group.</td></tr>
<tr><td>Web</td><td>{TOTAL['screen']} screens, each with its route, offer 44 actions and omit 5 with a reason. Every user action is offered or omitted.</td><td>One gate, <code>apps/web/src/ontology/gate.vibe</code>, asks the shared ontology before a thread command is submitted, and the queue and request controls ask their screen's deciders. An object the client does not hold is not judged: the server decides.</td></tr>
<tr><td>Desktop</td><td>4 files: backend process, server exposure, SSH prompts, updates. The update flow and the restart decisions run on the lowered deciders.</td><td>Everything else in the desktop app is not declared.</td></tr>
<tr><td>Mobile</td><td>Reads the shared ontology in 3 places: pending requests, thread activity, server updates.</td><td>No screens are declared for mobile. Its type-check does not lower <code>.onto</code> files first.</td></tr>
</table>
<p>Every file, with what it declares:</p>
<table><tr><th>File</th><th>Declares</th></tr>{source_rows()}</table>

<h2>The forms of the language</h2>
<p>A <code>.onto</code> file is a Vibe file. The seven declarations below are the core. The area sections above showed the rest: <code>role</code>, <code>use</code>, <code>variant</code>, <code>storage</code>, <code>projection</code>, <code>translate</code>, <code>provider</code>, <code>wire</code> and <code>screen</code>. Everything else in the file is ordinary Vibe and is left alone. <code>packages/onto/docs/language.md</code> has the grammar and every form beside what it lowers to.</p>

<h3>object: a thing with identity</h3>
<p>You saw one above. Without <code>backed by</code>, an object becomes a Vibe <code>schema</code> with a branded id of its own (see <code>packages/onto/examples/board.onto</code>).</p>

<h3>shape: what several objects share</h3>
<p>Palantir calls this an interface. A shape lists properties. An object that says <code>is InThread</code> must have them, and the compiler checks.</p>
{code(shape_src + ["", ONTO[cp_line]], f"t3code.onto, lines {shape_start + 1} and {cp_line + 1}")}
{code(lowered(shape_start, len(shape_src)) + [""] + lowered(cp_line, 1), "lowers to")}

<h3>link: how two objects connect</h3>
<p>A link is stored as one object's key inside the other. It reads in both directions: a run <i>runs in</i> a thread, a thread <i>has</i> runs.</p>
{code(link_src, f"t3code.onto, line {link_start + 1}")}
<p>It becomes two typed helpers, one for each direction.</p>
{code(lowered(link_start, 1), "lowers to", wrap=True)}

<h3>lifecycle: the states, and what moves between them</h3>
<p>The request's lifecycle above becomes a list of states, a type, a check that the states match the contract exactly, a <code>match</code> that says what each action does from each state, and a step function that answers "which action moves this object to that state".</p>
{code(cut(life_low, 170), f"t3code.onto.vibe, line {life_start + 1} (one line, wrapped for reading)", wrap=True)}

<h3>action: the only way anything changes</h3>
<p>You saw <code>RespondToRuntimeRequest</code>, <code>PinThread</code> and <code>CancelQueuedRun</code> above. Every action names who may run it: <code>user</code>, <code>provider</code> or <code>system</code>. The lifecycle says in which states it is valid. It lowers to a decider, and, when it emits an event that carries its object, to the function that builds that event.</p>

<h3>given: a fact the server supplies</h3>
<p>Some rules need a fact the ontology cannot compute. A pull request watch is matched to its link by host, repository and number, using the source-control package's key helpers. The shared contracts package must not import those. So the action names the fact, and its type, with <code>given</code>. The server finds the fact and hands it over. The rule itself, and its message, stay in the ontology.</p>
{code(block(ONTO, "action SyncThreadPullRequestWatch")[1], f"t3code.onto, line {block(ONTO, 'action SyncThreadPullRequestWatch')[0] + 1}", wrap=True)}
<p>The server's side is a lookup and one call. If it forgets the fact, the call does not compile: the fact is part of the decider's input type.</p>
{code(around(ORCH, "const watchStartedAt = threadPullRequestsOf", 2, 5)[1], "apps/server/src/orchestration-v2/Orchestrator.vibe")}
<p>{sum(1 for a in DESC["actions"] if a.get("given"))} actions take a given fact today. The JSON description lists them apart from the command's inputs, so an agent knows which facts it must find before it can ask.</p>

<h3>derive: a value you compute instead of storing</h3>
<p>A thread has no "state" field. It has two timestamps. The ontology derives one state from them, and the thread's lifecycle is built on that.</p>
{code([ONTO[derive_line]], f"t3code.onto, line {derive_line + 1}", wrap=True)}
{code(lowered(derive_line, 1), "lowers to", wrap=True)}

<h3>event: what is recorded when an action runs</h3>
<p>An event is one kind of record in the server's log. <code>carries</code> says which object is inside it. That is what lets an action build it.</p>
{code([ONTO[event_line]], f"t3code.onto, line {event_line + 1}", wrap=True)}
{code(lowered(event_line, 1), "lowers to", wrap=True)}
<p>If the server's event list has no such event, or the event holds something else, this line does not compile.</p>

<h2>Five changes, before and after</h2>
<p>Each of these was made for real, the compilers were run, and the output was saved. Changes 1 to 3 and 5 were then undone. Change 4 was kept: it was a real gap. The full records are in <code>packages/onto/docs/changes/</code>. Changes 1 to 3 were recorded on the first version of the ontology, so their counts are the older ones.</p>

<h3>1. Add a new reason an answer cannot be delivered</h3>
<p><b>Before:</b> a new <code>if</code> in the service, a new string in the error, and a search for every reader of that string. Nothing told you if you missed one.</p>
<p><b>Now:</b> one line in the ontology. The Vibe compiler names the one place in the server that must handle it.</p>
{code(c1[0], "the change, and what the compilers said", wrap=True)}

<h3>2. Add a state to a run</h3>
<p><b>Before:</b> add the word to the contract, then read the 96 lines of <code>Orchestrator.vibe</code> that name a run status as a string, and decide for each whether it needs the new one. The compiler stayed silent.</p>
<p><b>Now:</b> add the word to one line. The ontology compiler will not accept a state nothing reaches.</p>
{code(c2[0], "first try", wrap=True)}
<p>Add the moves in and out. It will not accept a move by an action that does not exist, and it lists the ones that do.</p>
{code(c2[1][c2[1].index("$ onto check"):], "second try", wrap=True)}
<p>Declare the action. Now the ontology is sound, and Vibe reports the last thing left: the contract does not have the state yet.</p>
{code(c2[2], "third try", wrap=True)}

<h3>3. Add an action</h3>
<p><b>Before:</b> a new case in the dispatch switch and a hand-written guard. Whether the guard agreed with the other guards on that object was up to the author.</p>
<p><b>Now:</b> declare the action. It is refused until a lifecycle says when it is valid.</p>
{code(c3[0][c3[0].index("$ onto check"):], "first try", wrap=True)}
<p>Add the move from <code>expired</code> back to <code>pending</code>. Refused again: the ontology had said an expired request is finished.</p>
{code(c3[1], "second try", wrap=True)}
<p>Take <code>expired</code> out of <code>terminal</code>. Sound. The decider exists, the server compiles, and anyone can ask when the action is valid.</p>
{code(c3[2][c3[2].index("$ onto check"):], "third try", wrap=True)}

<h3>4. A handler changes more than its action said</h3>
<p>This one was not staged. When the retry of a failed workspace preparation was moved onto its event function, the server stopped compiling. The handler clears <code>completedAt</code>. The ontology had only said the action <code>sets status</code>.</p>
<p><b>Before:</b> nothing compared what a handler wrote with what anyone said it writes.</p>
<p><b>Now:</b> the compiler names the property and the place. The fix is one word.</p>
{code(c4, "packages/onto/docs/evidence/undeclared-set.txt", plain=True, wrap=True)}

<h3>5. The server accepts a command nobody declared</h3>
<p><b>Before:</b> a new command was a new case in a switch. Nothing asked who may send it or when it is valid.</p>
<p><b>Now:</b> take the <code>command</code> line away from one action and the server stops compiling at the one call that hands thread commands to the ontology. The error names the command.</p>
{code(c5[0], "the change, and what the compilers said", wrap=True)}

<h2>What the compiler refuses</h2>
<p>These are the actual messages. Each names the file, the line, and the valid choices. The broken files are in <code>packages/onto/docs/evidence/bad/</code>.</p>
{code(evidence("evidence/refusals.txt"), "packages/onto/docs/evidence/refusals.txt", plain=True, wrap=True)}
<p>Mistakes inside a type or a condition are caught by Vibe itself, on the right line of the <code>.onto</code> file, because the lowered code keeps its line numbers.</p>

<h2>How an agent uses it</h2>
<p>The compiler also writes the whole ontology as JSON. This is the entry for one action. An agent or a screen reads it to learn who may run the action, in which states, why it might be refused, and which function builds its event.</p>
{code(respond_json, "from packages/onto/docs/t3code-ontology.json", wrap=True)}
<p>The same JSON is exported by the lowered module as <code>Ontology.ontology</code>, so the running server can answer "what may a user do to this request right now" with one call: <code>Onto.validActions(Ontology.ontology, "RuntimeRequest", "pending", "user")</code>.</p>
<p>An agent can also ask in words. These are real answers:</p>
{code(evidence("evidence/ask.txt"), "packages/onto/docs/evidence/ask.txt", plain=True, wrap=True)}
<p><code>packages/onto/SKILL.md</code> teaches a coding agent the language: every form, the commands, how to add a state, an action or a command, and what not to do (never edit the generated file, never hand-write a guard or an event the ontology already declares, never silence an undeclared-move warning).</p>

<h2>How to run everything</h2>
{code(evidence("evidence/run.txt"), "from the repository root, branch onto/core", plain=True, wrap=True)}

<h2>What is not done</h2>
<ul>
<li><b>Every command asks its decider, but four checks inside handlers are still by hand.</b> Sending a message still skips two kinds of stale automatic continuation by hand. Settling background work checks for a turn started since the Stop after it has settled the stopped run, so that check cannot move ahead of the work. Rolling back still checks the provider thread, the provider's capabilities, the workspace and the provider turn in the handler; those are other objects, read from services.</li>
<li><b>{len(HAND_RUN_EVENTS)} run event is still written by hand</b>, in {", ".join(sorted(set(HAND_RUN_EVENTS)))}: the terminal event after a provider turn. Its tests build runs with no status, which the lifecycle refuses to read, so moving it needs those tests changed first. It is still checked at the event store.</li>
<li><b>Moves a provider reports are checked, not refused.</b> When a provider says a run finished, the server stores it. A move the lifecycle does not declare is logged.</li>
<li><b>An action builds one event.</b> When answering a request also updates a node and a turn item, the server still builds those two.</li>
<li><b>No decider for a partial object.</b> The web app holds thread shells, not whole threads. Derived values accept a part of an object; deciders do not yet, so the web's gate does not judge an object it does not hold.</li>
<li><b>Vibe cannot load a <code>.onto</code> file directly.</b> The lowered file is written beside its source by every script that needs it, and is ignored by git. VIP-83 in the vibelang repository proposes a loader hook and editor diagnostics. It is a proposal, not built.</li>
<li><b>The merged tree is not proven by its tests yet.</b> Before the merge, this branch passed the orchestration and ontology tests: 114 files, 1,844 tests. After merging the other lanes' work, the server type-checks and the language's 137 tests pass, but one provider integration test hangs. It hangs the same way on the shared trunk without this branch. The whole server suite was last run in round 2 (5,149 passing, the same 5 failures as the untouched base).</li>
</ul>
<footer>Built by <code>packages/onto/docs/build-explainer.py</code> from the files it names. To refresh: run the commands above, then the script.</footer>
</main></body></html>
""")

(DOCS / "explainer.html").write_text("".join(parts))
print(f"wrote {DOCS / 'explainer.html'} ({len(''.join(parts))} bytes)")
