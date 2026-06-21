---
name: browser-event-agent
description: "Use the Browser Event Agent extension to see DOM state, capture UI events, and control the browser from Hermes."
version: 0.1
author: Washington Imae
type: tool
---

# Browser Event Agent — Hermes Skill

This skill integrates with the Browser Event Agent Chrome extension. It gives Hermes real-time access to:
- All DOM events (click, key, scroll, touch, etc.)
- Full interactive element tree of the current page
- Ability to click, type, scroll, and hover

## Prerequisites

1. Chrome extension installed (see repo README)
2. Agent server running: `python3 agent_server.py`
3. Extension popup shows green "Connected"

## Tools

When queried, call the agent server to get UI state or execute actions.

### Get Current State

```
http://127.0.0.1:9789/health
```

Returns JSON with:
- page URL, title
- interactive elements (tag, id, text, selector, rect, visible, disabled)
- recent events (last 50)
- stats (total events, tabs tracked)

### Execute Actions

Send a JSON command via WebSocket to `ws://127.0.0.1:9789`.

Actions:
- `{"action":"click","selector":"#my-button"}`
- `{"action":"type","selector":"#email","text":"user@test.com"}`
- `{"action":"scroll","y":500}`
- `{"action":"navigate","url":"https://example.com"}`
- `{"action":"highlight","selector":"#target","duration":2000}`

### Find Elements

The LLM can search the DOM snapshot for elements matching criteria.
Use the `get_state()` response and filter by text, tag, role, or aria attributes.

## Workflow

When the user asks you to do something in the browser:

1. Call the agent server to get current state
2. Identify the right element(s) from the snapshot
3. Plan the action sequence
4. Send actions one at a time
5. Verify each step via state check
6. Report result to user

## Example

User: "Open GitHub and star the whitepaper repo"

1. Get state → page is GitHub, not logged in
2. Navigate to https://github.com/washingtoneimae-dot/5g-ssb-whitepaper
3. Wait for page load (check state again)
4. Find "Star" button in DOM snapshot
5. Click it
6. Confirm star count changed
7. Report: "Starred the 5G SSB whitepaper repo"
