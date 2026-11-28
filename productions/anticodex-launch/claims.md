# Accuracy receipt — every claim in the film, and where it comes from

Film: `out/ANTICODEX-20s.mp4` · 20.00 s · 1920×1080 · 60 fps · 1,200 frames
Source of truth: `github.com/ThaddeusHackz/ANTICODEX` at commit
`913608cf982f7368e7d1ec4bc37907ea2190a769` (README, `LICENSE`, `web/public/favicon.svg`).

Nothing in the film comes from anywhere else. There are no invented metrics, no
user counts, no roadmap promises. Each on-screen line is reproduced below with the
line number that proves it, so the claim can be checked without trusting the video.

| # | Timecode | On-screen text | Provenance | Line |
|---|----------|----------------|------------|------|
| 1 | 0.9–2.6 s, 18.0–19.1 s | `ANTICODEX` / `THE UNIVERSAL AI WORKSPACE` | README intro: "**The universal AI workspace.**" | 5 |
| 2 | 3.9–6.4 s | `28` `PROVIDER ENDPOINTS` | "**28 provider endpoints**: NVIDIA NIM and Numes AI first…" | 7 |
| 3 | 4.5–5.1 s | `NVIDIA NIM · OpenAI · Anthropic · Gemini` / `DeepSeek · Grok · Kimi · Qwen` | same sentence, provider list verbatim | 7 |
| 4 | 4.6–5.2 s | `+ any OpenAI- or Anthropic-compatible gateway` | same sentence, "+ any OpenAI-/Anthropic-compatible gateway" | 7 |
| 5 | 5.0–6.4 s | receipt `README.md · 28 provider endpoints` | points at line 7 itself | 7 |
| 6 | 7.4–11.6 s | `45,762` `AGENT SKILLS, RETRIEVABLE BY MEANING` | "**Skills (45,762)** — a pinned corpus… **retrievable by meaning**" | 106 |
| 7 | 8.2–8.9 s | `hybrid BM25 + name/tag boosts · deterministic` | same row: "(hybrid BM25 + name/tag boosts, deterministic)" | 106 |
| 8 | 8.5–9.2 s | `pinned corpus · grounded into every turn` | same row: "pinned corpus… **grounded into every chat turn**" | 106 |
| 9 | 9.9–10.9 s | `RETRIEVAL · TOP-K · HARD TOKEN BUDGET` | same row: "with hard budgets" (visual is decorative, the words are not) | 106 |
| 10 | 10.2–11.6 s | receipt `README.md · Skills (45,762)` | points at line 106 | 106 |
| 11 | 12.3–13.0 s | `REA` `REVERSE ENGINEER ANYTHING, AS A SURFACE` | "**REA** — Reverse Engineer Anything as a first-class surface" | 96 |
| 12 | 13.3–14.2 s | `207 TOOLS · PLAN SHOWN BEFORE ANYTHING RUNS` | "…**REA's own plan, shown before anything runs**… all 207 tools" | 96 |
| 13 | 13.7–14.4 s | `fingerprinted plan · refused if it changed` | "the plan is fingerprinted; a plan that changed is refused" | 96 |
| 14 | 14.0–14.6 s | `verified by a real MCP handshake` | "verify (config file **and** a real MCP handshake listing its tools)" | 96 |
| 15 | 12.5–14.2 s | rail `CHECK → PLAN → APPLY → VERIFY` | the same arrow chain in the row, same order | 96 |
| 16 | 15.3–15.9 s (draft only) | `APACHE-2.0` | "Apache-2.0 (see `LICENSE`)" — and `LICENSE`: Copyright 2026 ANTICODEX | 419 |
| 17 | 16.9–17.6 s | `APACHE-2.0 · OPEN SOURCE · POWERED BY YOUR OWN KEYS` | license line + intro "powered by *your* model keys" | 419, 5 |
| 18 | 18.5–19.1 s | `github.com/ThaddeusHackz/ANTICODEX` | the repository this film is about | — |

Also carried visually rather than in words: the mark (nested diamond + core dot) and
the palette are taken from `web/public/favicon.svg`, not redrawn by eye.

## What the film deliberately does **not** say

- It never shows `3.0.0`, `Agent Teams`, or `Sites`. ANTICODEX's own README calls that
  version an unreleased draft, so a launch film has no business implying it shipped.
- It never claims downloads, stars, or benchmarks. The repo has none of those numbers.
- It never calls REA "autonomous". Its own docs describe a plan shown first, which is
  the opposite claim, and the film says that instead.

## Check it yourself

```bash
gh api repos/ThaddeusHackz/ANTICODEX/contents/README.md \
  -H "Accept: application/vnd.github.raw" | sed -n '5p;7p;96p;106p;419p'
```
