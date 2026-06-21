# Browser Event Agent

**An AI agent that sees every UI event — no screenshots, no CDP, raw DOM intelligence.**

A browser extension + Hermes skill that intercepts every user interaction (click, scroll, key, touch, drag, zoom, long press) and streams them to an LLM-powered agent. The agent understands the full DOM state, can answer questions about the UI, and can inject actions (click, type, scroll) back into the page.

## How It's Different

| Approach | Example | Speed | Precision |
|---|---|---|---|
| Screenshot agents | Claude Computer Use, Hermes `computer_use` | ~5-10s/action | Pixel-level (coarse) |
| DOM API agents | Playwright, Puppeteer | ~100ms/action | Element-level (precise) |
| **Event-layer agent** | **This project** | **~10ms/event** | **Event-level (sub-element)** |

We sit inside the browser's event loop — the same layer the app itself listens on. We don't screenshot. We don't parse HTML. We read the raw signals.

## Architecture

```
Browser Extension (content.js) ──WebSocket──► Hermes Agent Server
                                                    │
User clicks  ──►  event captured  ──►  JSON sent   ├── "What's on screen?"
                                                    ├── "What just happened?"
                                                    └── "Click #submit"
                                                    │
Agent decides  ◄── action injected  ◄── JSON recv  ◄── Hermes LLM
```

## What It Sees

Every event: click, dblclick, keydown, keyup, scroll, wheel, touchstart/move/end, input, change, drag, focus, blur, contextmenu, pointer events, clipboard events, composition events.

Plus composite gestures we detect: long press (pointerdown + timer), pinch zoom (2 touch points), swipe (touch velocity).

Plus full DOM snapshots every 2s — every interactive element with tag, id, text, role, aria label, bounding box, visibility state, disabled state, CSS selector.

## What It Does

| Action | Example |
|---|---|
| Click | `{"action":"click","selector":"#submit-btn"}` |
| Type | `{"action":"type","selector":"#email","text":"user@example.com"}` |
| Scroll | `{"action":"scroll","y":500}` |
| Hover | `{"action":"hover","selector":".dropdown"}` |
| Highlight | `{"action":"highlight","selector":".menu","duration":2000}` |
| Fill form | `{"action":"type","selector":"#form","childActions":[...]}` |
| Navigate | `window.location.href = "https://..."` |

## LLM Intelligence Layer

The raw events are just structured JSON. The LLM is what makes them meaningful.

- **The LLM receives** → "User clicked at (420, 315) on a button that says 'Submit'"
- **The LLM understands** → "They submitted a form"
- **The LLM decides** → "Wait for the success message to appear, then click 'Download CSV'"
- **The LLM acts** → Sends back `{"action":"click","selector":"#download"}`

The extension provides the *senses*. The LLM provides the *brain*.

## Build Order

See `plans/` directory for the detailed build plan with each phase.

| Phase | What | Output |
|---|---|---|
| 1 | Event capture → WebSocket | Working extension that streams events |
| 2 | Agent server receives events | Running server on 127.0.0.1:9789 |
| 3 | DOM snapshots | Agent can see what's on screen |
| 4 | Action injection | Agent can click and type |
| 5 | LLM integration | Agent + Hermes can reason about UI |
| 6 | Gesture detection | Long press, pinch zoom, swipe |
| 7 | Pattern learning (optional) | Agent learns user habits |

## Repository

```
browser-event-agent/
├── extension/
│   ├── manifest.json
│   ├── content.js
│   ├── background.js
│   └── popup/
├── server/
│   ├── agent_server.py
│   └── requirements.txt
├── hermes_skill/
│   └── SKILL.md
├── plans/
│   └── BUILD_PLAN.md
└── README.md
```

## Connections

- **Bit Protocol** — timestamp every automated action to Bitcoin. Verifiable agent audit trail.
- **Hermes Agent** — plugs in as a native Hermes tool: `agent.get_state()`, `agent.click()`, `agent.type()`.
- **5G SSB Observer** — same pattern: intercept existing signals, extract value.

---

Built by [Washington Imae](https://github.com/washingtoneimae-dot) — 17, self-taught, Kenya.
