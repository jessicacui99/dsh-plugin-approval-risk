# dsh-plugin-approval-risk

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-0.2.2--rc.5%2B-4c6ef5)](https://github.com/deepseek-ai/deepseek-harness)

**English** | [中文](README.md)

DSH asks you to approve a permission prompt; this plugin answers "but what does it *do*?" — one sentence of conclusion plus 2–4 concrete effects, written by the model your session is already using.

- **Plain-language explanation**: the pending call, its arguments and the approval reason go to the session's current `provider` / `model`; the card shows what the command touches, what it can break, and whether that is reversible.
- **Risk level at a glance**: `high` / `medium` / `low` badge, plus the exact sandbox scope this call is requesting (`danger-full-access`, `workspace-write`, `read-only`).
- **No blank states**: a local rule summary renders immediately while the model answers, and stays as the fallback when the model times out, errors or is not configured.
- **Multi-line commands**: loops, pipes and heredocs are read in context — the thing keyword rules cannot do.
- **No credentials of its own**: the plugin only names a route; API keys stay in your DSH installation.

Shown in thinking process 
<img width="2580" height="1660" alt="image" src="https://github.com/user-attachments/assets/95210740-e301-4115-90af-08aaf64950b9" />

Shown in card 
<img width="2854" height="1834" alt="image" src="https://github.com/user-attachments/assets/bdaed0ce-6ad6-4b57-8981-b73652facb46" />


## 1. Install

```sh
dsh plugin --profile desktop add github:jessicacui99/dsh-plugin-approval-risk
```

Replace `desktop` with your profile name (`web` for a Web deployment). To install from a local checkout instead: **Settings → Plugins → Add plugin**, then pick the directory.

Then **reload the page once** (the client half loads at page boot). No app restart is needed.

Upgrading is remove-then-add — the bundle comes from the repository, so there is no registry version to update in place:

```sh
dsh plugin --profile desktop remove dsh-plugin-approval-risk
dsh plugin --profile desktop add github:jessicacui99/dsh-plugin-approval-risk
```

Uninstalling removes the bundle only; the plugin keeps no settings, files or keys.

## 2. Usage

Just do something that needs approval. Any tool that asks for a wider sandbox, or any composition using the `ask` approval policy, gets the note automatically.

A quick way to see it: tell DSH *"write a file outside this workspace"* and let it request `danger-full-access`. The card then shows:

- the command that is about to run,
- a badge and one-line conclusion,
- 2–4 bullet points,
- the scope this call is asking for,
- a footer naming the model that wrote it (`— <model id>`).

Nothing to enable per session, no command to remember. When the model is unavailable the footer says so and the bullet points come from the built-in rules instead.

## 3. How it works

| Seam | Behaviour |
|---|---|
| Client slot `conversation.approval.detail` | Replaces the default command renderer for the approval card; renders command + note |
| Host command `/approval-explain` | Internal command the card calls once per pending call, carrying the tool-call id and UI language |
| Session log (`tool/call`, `approval/asked`) | The host reads that exact call and its approval reason — the card never has to ship arguments over the wire |
| `session.requestHeader()` → `ctx.llm.stream()` | One small request (`temperature: 0`, `maxTokens: 600`) on the session's own model route |
| Log-only `command/run` / `command/done` records | Where the explanation text is stored; it never enters the model transcript |
| `ctx.locale` | Bilingual dictionaries, `zh` + `en`; the request asks the model to answer in the active UI language |

Data flow, in one line: approval card → `/approval-explain` → session log lookup → one model call → parsed note.

## 4. Configuration

No configuration keys today — install and it runs. These values are compiled in:

| Setting | Value | Effect |
|---|---|---|
| Request timeout | 45 s | A slow provider gives up and the card falls back to local rules |
| `maxTokens` | 600 | Caps the explanation length, and the cost of one prompt |
| Argument payload cap | 4 000 chars | Bulk fields (`content`, `old_string`, …) are truncated before they leave the machine |
| Rendered points | 4 max | Longer model output is cut to the first four bullets |
| Requests per card | 1 | The answer is cached per tool-call id, so remounting does not re-ask |

## 5. Verification and limits

**Installed correctly if** the next approval card shows a badge plus bullet points, and its footer names a model. If the footer says the model explanation is unavailable, the host command did not answer — check that the profile has a model configured, then reload the page.

| Limit | Detail |
|---|---|
| Approval cards only | Ordinary assistant messages and other UI are untouched |
| Model judgment | Can be wrong or incomplete; the note is help, not a guarantee |
| Menu entry | `/approval-explain` appears in the `/` menu; it is the internal transport for the card |
| Cost | One small request per approval prompt, billed to your own provider |
| Sent off-machine | Tool name, its arguments (truncated), the approval reason, the session working directory |

## 6. License

MIT — see [LICENSE](LICENSE).
