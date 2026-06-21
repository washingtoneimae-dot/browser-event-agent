# ─── Browser Event Agent — Agent Server ───
# Receives events from the browser extension via WebSocket,
# stores them, and lets the Hermes LLM query the current UI state.

# Usage: python3 agent_server.py
# Then load the extension in Chrome, and events will start flowing.

import asyncio
import json
import sys
from collections import deque
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse

try:
    import websockets
except ImportError:
    print("Install websockets: pip install websockets")
    sys.exit(1)

# ─── Agent Server ──────────────────────────────────────────

class AgentServer:
    def __init__(self):
        # Rolling window of events (last 10,000)
        self.events = deque(maxlen=10000)
        # Latest DOM snapshots by tab
        self.snapshots = {}
        # Current page context
        self.current_page = None
        # Connected clients for broadcasting actions
        self.clients = set()

    async def ws_handler(self, websocket):
        """Handle WebSocket connections from the browser extension."""
        self.clients.add(websocket)
        print(f"[BEA] Client connected ({len(self.clients)} total)")
        try:
            async for message in websocket:
                data = json.loads(message)
                event_type = data.get('type', '')

                if event_type == 'DOM_SNAPSHOT':
                    # Store DOM snapshot
                    url = data.get('url', 'unknown')
                    self.snapshots[url] = {
                        'timestamp': data.get('timestamp'),
                        'elements': data.get('elements', []),
                        'title': data.get('title', ''),
                    }
                    self.current_page = url
                else:
                    # Store regular event
                    self.events.append(data)
                    self.current_page = data.get('page', {}).get('url', self.current_page)

        except websockets.exceptions.ConnectionClosed:
            pass
        finally:
            self.clients.discard(websocket)
            print(f"[BEA] Client disconnected ({len(self.clients)} total)")

    def get_state(self):
        """Return current UI state for LLM consumption."""
        snap = self.snapshots.get(self.current_page, {})
        recent_events = list(self.events)[-50:]
        return {
            'page': self.current_page,
            'title': snap.get('title', ''),
            'interactive_elements': snap.get('elements', []),
            'recent_events': [{
                'type': e.get('type'),
                'timestamp': e.get('timestamp'),
                'element': e.get('element', {}),
                'data': e.get('data', {}),
            } for e in recent_events],
            'stats': {
                'total_events_captured': len(self.events),
                'tabs_tracked': list(self.snapshots.keys()),
            },
        }

    def find_element(self, text=None, tag=None, role=None, aria=None):
        """Find elements matching criteria from the latest snapshot.
        The LLM uses this to find the right selector for an action."""
        results = []
        for url, snap in self.snapshots.items():
            for el in snap.get('elements', []):
                score = 0
                if text and text.lower() in (el.get('text') or '').lower():
                    score += 3
                if tag and tag.upper() == el.get('tag', '').upper():
                    score += 2
                if role and role == el.get('role'):
                    score += 2
                if aria and aria.lower() in (el.get('aria') or '').lower():
                    score += 2
                if score > 0:
                    results.append({**el, 'match_score': score, 'tab': url})
        results.sort(key=lambda x: x['match_score'], reverse=True)
        return results[:10]


# ─── HTTP Server for Background Worker ─────────────────────

server_state = None  # Set after WebSocket server starts

class DOMHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        path = urlparse(self.path).path
        if path == '/dom' and server_state:
            content_length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_length)
            data = json.loads(body)
            server_state.snapshots[data.get('url', 'unknown')] = {
                'timestamp': data.get('timestamp'),
                'elements': data.get('elements', []),
                'title': data.get('title', ''),
            }
            self.send_response(200)
            self.end_headers()
        else:
            self.send_response(404)
            self.end_headers()

    def do_GET(self):
        path = urlparse(self.path).path
        if path == '/health':
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            stats = server_state.get_state() if server_state else {'status': 'starting'}
            self.wfile.write(json.dumps({'status': 'ok', 'server': 'BEA', **stats}).encode())
        else:
            self.send_response(404)
            self.end_headers()

    def log_message(self, format, *args):
        pass  # Suppress HTTP server logs


async def main():
    server = AgentServer()
    global server_state
    server_state = server

    # Start HTTP server for background worker snapshots
    httpd = HTTPServer(('127.0.0.1', 9789), DOMHandler)
    httpd.timeout = 0.5
    httpd_thread = asyncio.to_thread(httpd.serve_forever)

    print("=" * 50)
    print("Browser Event Agent — Server")
    print("=" * 50)
    print(f"  WebSocket: ws://127.0.0.1:9789   (browser events)")
    print(f"  HTTP:      http://127.0.0.1:9789  (health checks)")
    print()
    print("  Load the extension in Chrome and start browsing.")
    print("  Events will appear here in real-time.")
    print("=" * 50)
    print()

    # Start WebSocket server
    async with websockets.serve(server.ws_handler, '127.0.0.1', 9789, max_size=2**20):
        # Run HTTP server in background
        asyncio.get_event_loop().run_in_executor(None, lambda: httpd.serve_forever())
        await asyncio.Future()  # run forever


if __name__ == '__main__':
    asyncio.run(main())
