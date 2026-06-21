// popup.js — Connection status indicator
(function() {
  const status = document.getElementById('status');
  const events = document.getElementById('events');
  
  // Try connecting to agent server via background script
  chrome.runtime.sendMessage({type: 'PING'}, (resp) => {
    if (chrome.runtime.lastError || !resp) {
      status.textContent = '❌ Agent offline';
      status.style.color = '#c00';
    } else {
      status.textContent = '✅ Connected';
      status.style.color = '#090';
    }
  });
})();
