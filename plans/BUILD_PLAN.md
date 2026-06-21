# Build Plan — Browser Event Agent MVP

**Goal:** A browser extension + Hermes skill that lets an AI agent see every UI event, understand the DOM, and act on it — all without screenshots.

**Core principle:** The extension provides raw senses (events + DOM). The LLM provides intelligence (understanding + decision + action). Each phase builds a new sense, then lets the LLM make it meaningful.

---

## Phase 0: Scaffold Repo (30 min)

**What:** Set up the repository structure with placeholder files.

**Files to create:**
- `extension/manifest.json` — Chrome extension manifest v3
- `extension/content.js` — empty shell with WebSocket connection
- `extension/background.js` — empty shell
- `server/agent_server.py` — minimal WebSocket server stub
- `README.md` — project overview

**Intent:** Skeleton you can load into Chrome and test the connection before adding real logic.

**LLM role:** None yet. Pure wiring.

---

## Phase 1: Event Capture → WebSocket (1 evening)

**What:** Every DOM event gets captured and streamed to the agent server as JSON.

**Files:**
- `extension/content.js` — event listeners for all 30+ event types, `buildEventPayload()` builder, `getCSSSelector()` generator, WebSocket connection with auto-reconnect

**Key mechanics:**
- Capture phase (`{capture: true}`) — catches events before page scripts can `stopPropagation()`
- Passive listeners (`{passive: true}`) — doesn't slow down scroll/touch
- CSS selector generation — walking up the DOM tree to produce unique selectors
- Auto-reconnect WebSocket every 1s if agent server isn't up yet

**LLM role:** The LLM receives events and starts building a picture. At minimum, it can answer:
- "What just happened?" (last N events)
- "What did the user type?" (key events)
- "Where did they click?" (coordinates + element)

**Agent server must:**
```python
# Receive events, store rolling window of 10,000
self.events.append(data)
# Let the LLM query via Hermes
handle_query("current_state")
handle_query("events_since:<timestamp>")
```

**Verification:** Load extension, click around any website, see events appear in the server console.

---

## Phase 2: DOM Snapshots (1 evening)

**What:** Every 2 seconds, the extension captures all interactive elements on the page and sends them to the agent.

**Files:**
- `extension/content.js` — `buildDOMSnapshot()` function
- `extension/background.js` — relays snapshots from content script to agent via HTTP POST

**Snapshot includes:**
For every interactive element (a, button, input, select, textarea, [role=*], [tabindex]):
- tag, id, text content (first 80 chars)
- type, role, aria-label
- CSS selector
- bounding box (x, y, w, h)
- visibility (in viewport?)
- disabled state

**LLM role:** This is where it gets powerful. Now the LLM can answer:
- "What buttons are on this page?"
- "What's the search bar's selector?"
- "Is the 'Confirm' button visible and enabled?"
- "What's the main form on this page?"

**The LLM fills gaps.** The snapshot sends raw data. The LLM interprets it:
- Raw: `{tag:"button", text:"", type:"submit", aria:"Confirm order"}`
- LLM sees: "This is a submit button for confirming an order"
- LLM knows: "After clicking this, I should wait for a confirmation message"

**Verification:** Open a page, trigger snapshots, query the server: "what's on the page right now?"

---

## Phase 3: Action Injection (1 evening)

**What:** The agent can now *do* things — click buttons, type text, scroll the page.

**Files:**
- `extension/content.js` — `executeAction()` handler in the WebSocket onmessage
- `server/agent_server.py` — query handler that translates agent decisions into action commands

**Actions:**
```json
{"action":"click","selector":"#submit"}
{"action":"type","selector":"#email","text":"hello@test.com"}
{"action":"scroll","x":0,"y":500}
{"action":"hover","selector":".dropdown"}
{"action":"highlight","selector":"#target","duration":2000}
```

**LLM role:** This is the brain. The LLM:
1. Receives the user's high-level request ("fill out this form and submit it")
2. Queries the agent server for current DOM state
3. Identifies the right selector for each field ("the email input is `#email`")
4. Sends actions one at a time
5. Waits, verifies each step worked by checking the next snapshot
6. Handles errors ("button not found, let me try an alternative selector")

**The LLM fills gaps here too:**
- Snapshot shows: `{tag:"div", text:"", role:"combobox", aria:"Country"}`
- LLM understands: "This is a dropdown. I need to click it first, then click the option"
- LLM sequences: click dropdown → wait for options to appear → click option

**Verification:** Ask the agent to "click the first link on Google" or "fill in this form."

---

## Phase 4: Hermes Skill Integration (1 evening)

**What:** Everything becomes accessible as Hermes Agent tools. You can type commands to Hermes and it uses the browser agent under the hood.

**Files:**
- `hermes_skill/SKILL.md` — Hermes skill that teaches the agent how to use the event stream

**Hermes tools:**
```python
browser_agent.get_state()      # Returns current DOM snapshot + recent events
browser_agent.click(selector)  # Click an element
browser_agent.type(selector, text)  # Type into an input
browser_agent.scroll(x, y)     # Scroll the page
browser_agent.fill_form(fields)  # Fill multiple fields at once
browser_agent.wait_for(selector)  # Wait until an element appears
```

**LLM role:** The full brain is now operational. The LLM:
- Receives your request in natural language
- Queries the DOM state
- Plans a sequence of actions
- Executes them
- Reports back what happened

**The LLM fills gaps everywhere:**
- "Search for Bitcoin news and save the first result"
- LLM: navigates to Google → types "Bitcoin news" → reads results → clicks first link → captures the page content → returns it
- All of this without a single screenshot. Just events + DOM + LLM reasoning.

**Verification:** `hermes, open a browser and search for "5G SSB observer" and tell me what the first result says`

---

## Phase 5: Gesture Detection (1 evening)

**What:** Detect composite gestures that aren't native events — long press, pinch zoom, swipe.

**Files:**
- `extension/content.js` — gesture detection logic on top of raw touch/pointer events

**Gestures:**
| Gesture | How We Detect It |
|---|---|
| Long press | pointerdown + 500ms timer without pointerup |
| Pinch zoom | 2 touch points + distance change > 10px |
| Swipe | touchstart → fast touchmove → touchend with velocity |
| Double tap | 2 touchstart events within 300ms |

**LLM role:** The LLM interprets *intent* from gesture patterns:
- Long press on an image → "user wants the context menu"
- Swipe on a carousel → "user wants to see the next item"
- Pinch on a map → "user wants to zoom out"
- Quick double tap on text → "user wants to select that word"

**Verification:** Open a touch-capable site, gesture, see the agent correctly identify what you meant.

---

## Phase 6: Pattern Learning (optional — stretch goal)

**What:** The agent learns from your behavior and starts anticipating actions.

**The idea:**
- Log every event sequence to a local SQLite database
- After enough repetitions, the LLM spots patterns:
  - "User always opens email after logging in"
  - "User always exports CSV after running this report"
  - "User always types the same 3 fields in this form"
- Agent offers to automate: "I notice you always do X after Y. Want me to handle that?"

**LLM role:** Pure intelligence layer. No code changes needed — the LLM itself identifies patterns from the event history.

**Files:**
- `server/pattern_learner.py` — simple pattern matcher (same action sequence repeated 3+ times)
- `server/events.db` — SQLite database of event sequences

**Verification:** Do the same task 3 times. Agent asks: "I notice you always do X after Y. Automate it?"

---

## Detailed MVP Scope

### What We Ship in v0.1

```
browser-event-agent/
├── extension/                    ← Chrome extension
│   ├── manifest.json             ← v3 manifest with permissions
│   ├── content.js                ← Event capture + action receiver
│   ├── background.js             ← DOM snapshot relay
│   └── popup/
│       ├── popup.html            ← Simple enable/disable toggle
│       └── popup.js              ← Connection status indicator
├── server/                       ← Local agent server
│   ├── agent_server.py           ← WebSocket server + event store
│   └── requirements.txt          ← websockets (only dependency)
├── hermes_skill/
│   └── SKILL.md                  ← Hermes skill file
├── plans/
│   └── BUILD_PLAN.md             ← This file
└── README.md                     ← Project overview
```

### What the LLM Handles (so we don't have to code it)

| Problem | Without LLM | With LLM |
|---|---|---|
| Finding the right element | need fuzzy matching, regex, heuristics | LLM reads the DOM snapshot and picks the right selector from context |
| Understanding intent | need hardcoded state machines | LLM reads the event sequence and infers user intent |
| Error recovery | need try-catch on every action | LLM reads the result, realizes it failed, tries something else |
| Form filling | need field type detection per site | LLM reads labels, placeholders, aria attributes and fills appropriately |
| Pattern detection | need statistical sequence mining | LLM reads event history and spots patterns directly |
| Natural language | need a separate NLU pipeline | LLM *is* the NLU pipeline |

**This is why the MVP is achievable.** The LLM takes care of all the "smart" parts. The extension just provides raw senses — events and DOM. The agent server just stores and forwards them. The LLM does the thinking.

### What We Code Ourselves

1. **Event capture** — 100 lines of JS. List of events + listener registration + JSON builder.
2. **WebSocket** — 20 lines. Connect, send, auto-reconnect.
3. **DOM snapshots** — 40 lines. querySelectorAll + element metadata extraction.
4. **Action injection** — 40 lines. Receive command → find element → dispatch events.
5. **Agent server** — 80 lines. WebSocket receiver + rolling buffer + query handler.
6. **Hermes skill** — 30 lines of markdown teaching Hermes the API.
7. **Popup UI** — 20 lines of HTML + 20 lines of JS.

**Total: ~350 lines of code.** That's a weekend project.

---

## Build Sequence & LLM Interaction

### Phase 1: Building with LLM help

You write the `content.js` event capture. But the LLM can help:

```
You: "I need to add right-click detection"
LLM: "contextmenu event is already in CAPTURE_EVENTS. The event.button 
     field shows 2 for right-click. In extractEventData, add a 
     contextmenu case to capture it."
```

### Phase 2: Testing with LLM help

You load the extension, click around, but the agent server isn't up yet:

```
You: "Events are being captured but I can't see them"
LLM: "Start the agent server first: python3 agent_server.py.
     The extension auto-reconnects every 1s. Then open console in the 
     extension's service worker — it should show 'Connected to agent'"
```

### Phase 3: Using the thing you built

Once it works, you use Hermes + the extension to automate things:

```
You: "Hermes, go to my Gmail and archive the last 3 promotional emails"
Hermes: "I'll open Gmail → find promotional emails → archive them"
[Agent sees the page load, finds the emails, clicks archive on each]
```

---

## Risk Mitigation

| Risk | Mitigation |
|---|---|
| Chrome kills WebSocket from content script | Content scripts persist as long as the tab is open. Reconnect on close. |
| Event flooding on busy pages | Throttle: batch 10 events or 100ms, whichever comes first. |
| Same-origin restrictions | Extension content scripts bypass CORS. No issues. |
| Sites block extensions | Capture phase fires before any page script can prevent it. |
| User not running agent server | Extension gracefully degrades — events are captured but not sent. Connect when server starts. |
| LLM hallucinates selectors | Agent server validates selectors exist before sending actions. Error recovery is LLM-driven. |

---

## From MVP to Product

After v0.1 works, the expansion path:

- **v0.2** — Firefox support (mirror manifest v2/v3)
- **v0.3** — Record & replay: save event sequences, replay them
- **v0.4** — Visual mode: take screenshots for when DOM isn't enough
- **v0.5** — Multi-tab awareness: agent knows about all open tabs
- **v0.6** — Pattern library: common automation presets (form filler, scraper, tester)
- **v0.7** — CLI mode: control browser from command line without opening Hermes

---

*Start with Phase 1. One evening. ~100 lines of JS. See events flowing. The rest follows.*
