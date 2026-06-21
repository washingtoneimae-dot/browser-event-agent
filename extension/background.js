// background.js — Relays DOM snapshots from content script to agent server
// Content script sends snapshot via chrome.runtime.sendMessage
// Background worker forwards it to the agent server via HTTP POST

const AGENT_HTTP = 'http://127.0.0.1:9789/dom';

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type === 'DOM_SNAPSHOT') {
    fetch(AGENT_HTTP, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...msg,
        tabId: sender.tab?.id,
        tabUrl: sender.tab?.url,
      }),
    }).catch(() => {
      // Agent server not running — silently ignore
    });
  }
});
