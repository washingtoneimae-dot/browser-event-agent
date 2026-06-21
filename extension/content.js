// ─── Browser Event Agent — content.js ───
// Captures every UI event and streams it to the agent server via WebSocket.
// Also receives commands from the agent and executes them (click, type, scroll, etc.)

// ─── All events to capture ───
const CAPTURE_EVENTS = [
  'click', 'dblclick', 'mousedown', 'mouseup', 'mousemove',
  'mouseenter', 'mouseleave', 'mouseover', 'mouseout',
  'contextmenu', 'wheel',
  'keydown', 'keyup', 'keypress',
  'touchstart', 'touchmove', 'touchend', 'touchcancel',
  'focus', 'blur', 'focusin', 'focusout',
  'input', 'change', 'submit', 'reset',
  'dragstart', 'drag', 'dragend', 'dragenter', 'dragover',
  'dragleave', 'drop',
  'scroll',
  'resize',
  'pointerdown', 'pointerup', 'pointermove', 'pointercancel',
  'copy', 'cut', 'paste',
  'compositionstart', 'compositionupdate', 'compositionend',
];

const AGENT_WS = 'ws://127.0.0.1:9789';
let ws = null;

function connect() {
  ws = new WebSocket(AGENT_WS);
  ws.onopen = () => console.log('[BEA] Connected to agent');
  ws.onclose = () => setTimeout(connect, 1000);
  ws.onmessage = (msg) => {
    try {
      const cmd = JSON.parse(msg.data);
      executeAction(cmd);
    } catch (e) {
      console.error('[BEA] Invalid command:', e);
    }
  };
}
connect();

function extractEventData(event) {
  const d = {};
  switch (event.type) {
    case 'click': case 'mousedown': case 'mouseup':
      d.button = event.button;
      d.clientX = event.clientX; d.clientY = event.clientY;
      break;
    case 'keydown': case 'keyup':
      d.key = event.key; d.code = event.code;
      d.ctrl = event.ctrlKey; d.shift = event.shiftKey;
      d.alt = event.altKey; d.meta = event.metaKey;
      break;
    case 'wheel':
      d.deltaX = event.deltaX; d.deltaY = event.deltaY;
      break;
    case 'touchstart': case 'touchmove': case 'touchend':
      d.touches = Array.from(event.touches).map(t => ({ id: t.identifier, x: t.clientX, y: t.clientY }));
      d.changedTouches = Array.from(event.changedTouches).map(t => ({ id: t.identifier, x: t.clientX, y: t.clientY }));
      break;
    case 'scroll':
      d.scrollX = event.target?.scrollLeft ?? window.scrollX;
      d.scrollY = event.target?.scrollTop ?? window.scrollY;
      break;
    case 'input': case 'change':
      d.value = event.target?.value;
      break;
    case 'drag': case 'dragover':
      d.clientX = event.clientX; d.clientY = event.clientY;
      break;
    case 'resize':
      d.width = window.innerWidth; d.height = window.innerHeight;
      break;
  }
  return d;
}

function getCSSSelector(el) {
  if (!el || el === document) return 'document';
  if (el === document.body) return 'body';
  if (el.id) return '#' + CSS.escape(el.id);
  const path = [];
  let current = el;
  while (current && current !== document.body && current !== document.documentElement) {
    let sel = current.tagName.toLowerCase();
    if (current.id) { path.unshift('#' + CSS.escape(current.id)); break; }
    if (current.className && typeof current.className === 'string') {
      const cls = current.className.trim().split(/\s+/).filter(c => c && !c.startsWith(':')).slice(0, 2);
      if (cls.length) sel += '.' + cls.map(c => CSS.escape(c)).join('.');
    }
    const parent = current.parentElement;
    if (parent) {
      const siblings = Array.from(parent.children).filter(s => s.tagName === current.tagName);
      if (siblings.length > 1) {
        sel += `:nth-child(${Array.from(parent.children).indexOf(current) + 1})`;
      }
    }
    path.unshift(sel);
    current = current.parentElement;
  }
  return path.join(' > ');
}

function buildEventPayload(event) {
  const el = event.target;
  const rect = el?.getBoundingClientRect?.();
  return {
    type: event.type,
    timestamp: Date.now(),
    data: extractEventData(event),
    element: {
      tag: el?.tagName || null,
      id: el?.id || null,
      classes: el?.classList ? Array.from(el.classList) : [],
      type: el?.type || null,
      name: el?.name || null,
      value: el?.value !== undefined ? String(el.value).slice(0, 100) : null,
      href: el?.href || null,
      placeholder: el?.placeholder || null,
      role: el?.getAttribute?.('role') || null,
      aria: el?.getAttribute?.('aria-label') || null,
      text: (el?.textContent || '').trim().slice(0, 100),
      rect: rect ? { x: rect.x, y: rect.y, w: rect.width, h: rect.height } : null,
      visible: rect ? (rect.top < window.innerHeight && rect.bottom > 0) : null,
      selector: getCSSSelector(el),
    },
    page: {
      url: window.location.href,
      title: document.title,
      scrollX: window.scrollX,
      scrollY: window.scrollY,
      viewportW: window.innerWidth,
      viewportH: window.innerHeight,
    },
  };
}

// Register capture-phase listeners
CAPTURE_EVENTS.forEach(evt => {
  document.addEventListener(evt, (event) => {
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(buildEventPayload(event)));
    }
  }, { capture: true, passive: true });
});

// ─── Long Press Detection ───
(function() {
  let timers = new Map();
  const THRESHOLD = 500;
  document.addEventListener('pointerdown', (e) => {
    const id = String(e.pointerId);
    timers.set(id, setTimeout(() => {
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'longpress', timestamp: Date.now(),
          data: { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY, duration: THRESHOLD },
          element: buildEventPayload(e).element,
          page: { url: window.location.href, title: document.title, scrollX: window.scrollX, scrollY: window.scrollY },
        }));
      }
    }, THRESHOLD));
  }, { capture: true });
  document.addEventListener('pointerup', (e) => {
    const id = String(e.pointerId);
    if (timers.has(id)) { clearTimeout(timers.get(id)); timers.delete(id); }
  }, { capture: true });
  document.addEventListener('pointercancel', (e) => {
    const id = String(e.pointerId);
    if (timers.has(id)) { clearTimeout(timers.get(id)); timers.delete(id); }
  }, { capture: true });
})();

// ─── Pinch Zoom Detection ───
(function() {
  let lastDist = null;
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      lastDist = Math.sqrt(dx*dx + dy*dy);
    } else { lastDist = null; }
  }, { capture: true, passive: true });
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && lastDist !== null) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.sqrt(dx*dx + dy*dy);
      const delta = dist - lastDist;
      if (Math.abs(delta) > 10) {
        lastDist = dist;
        if (ws?.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: 'pinchzoom', timestamp: Date.now(),
            data: { scale: delta > 0 ? 1.1 : 0.9, distance: dist, delta },
            page: { url: window.location.href, title: document.title },
          }));
        }
      }
    }
  }, { capture: true, passive: true });
})();

// ─── DOM Snapshot ───
function buildDOMSnapshot() {
  const interactives = document.querySelectorAll(
    'a, button, input, select, textarea, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [tabindex]:not([tabindex="-1"])'
  );
  return {
    type: 'DOM_SNAPSHOT',
    timestamp: Date.now(),
    url: window.location.href,
    title: document.title,
    elements: Array.from(interactives).slice(0, 200).map(el => {
      const rect = el.getBoundingClientRect();
      return {
        tag: el.tagName, id: el.id,
        text: (el.textContent || '').trim().slice(0, 80),
        type: el.type, role: el.getAttribute('role'),
        aria: el.getAttribute('aria-label'),
        selector: getCSSSelector(el),
        rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
        visible: rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight && rect.bottom > 0,
        disabled: el.disabled || false,
      };
    }),
  };
}

setInterval(() => {
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(buildDOMSnapshot()));
  }
}, 2000);

// ─── Action Injection ───
async function executeAction(cmd) {
  switch (cmd.action) {
    case 'click': {
      const el = document.querySelector(cmd.selector);
      if (el) { el.click(); el.focus(); return {ok:true}; }
      return {ok:false, error:'element not found: ' + cmd.selector};
    }
    case 'type': {
      const input = document.querySelector(cmd.selector);
      if (!input) return {ok:false, error:'element not found'};
      input.focus();
      // Clear and type
      input.value = '';
      if (cmd.text) {
        input.value = cmd.text;
        input.dispatchEvent(new Event('input', {bubbles:true}));
        input.dispatchEvent(new Event('change', {bubbles:true}));
      }
      return {ok:true};
    }
    case 'scroll': {
      const target = cmd.selector ? document.querySelector(cmd.selector) : window;
      if (target) { target.scrollBy(cmd.x || 0, cmd.y || 0); return {ok:true}; }
      return {ok:false, error:'scroll target not found'};
    }
    case 'hover': {
      const el = document.querySelector(cmd.selector);
      if (el) {
        el.dispatchEvent(new MouseEvent('mouseover', {bubbles:true}));
        el.dispatchEvent(new MouseEvent('mouseenter', {bubbles:true}));
        return {ok:true};
      }
      return {ok:false, error:'element not found'};
    }
    case 'highlight': {
      const el = document.querySelector(cmd.selector);
      if (el) {
        const orig = el.style.outline;
        el.style.outline = '2px solid #00ff00';
        setTimeout(() => el.style.outline = orig, cmd.duration || 1000);
        return {ok:true};
      }
      return {ok:false, error:'element not found'};
    }
    case 'navigate': {
      window.location.href = cmd.url;
      return {ok:true};
    }
    default:
      return {ok:false, error:'unknown action: ' + cmd.action};
  }
}

console.log('[BEA] Browser Event Agent loaded');
