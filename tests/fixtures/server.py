"""Controlled HTTP fixture server for testing src/linktest.js against real
network behavior. Stdlib only (http.server) — no installs. Started on demand
for a test run and stopped afterwards; never left running.

Usage: python3 server.py [port]   (default port 8899, binds 0.0.0.0)

Routes:
  /status/<code>        200,301,302,401,403,404,405,410,429,500,503
  /head-unsupported      405 on HEAD, 200 on GET (HEAD->GET fallback)
  /slow/<ms>             sleeps <ms> then responds 200 (timeout testing)
  /redirect-loop         redirects to itself (redirect-loop handling)
  anything else          404
"""
import http.server
import socketserver
import sys
import time

KNOWN_CODES = {200, 301, 302, 401, 403, 404, 405, 410, 429, 500, 503}


class Handler(http.server.BaseHTTPRequestHandler):
    def do_HEAD(self):
        self._handle('HEAD')

    def do_GET(self):
        self._handle('GET')

    def _handle(self, method):
        # self.path includes any query string (e.g. "/status/404?i=15") —
        # strip it before parsing, otherwise int("404?i=15") raises and
        # every code silently falls back to 404 regardless of what was
        # actually requested. Found via a real benchmark run that showed
        # an implausibly skewed classification mix.
        path = self.path.split('?', 1)[0]

        if path.startswith('/status/'):
            try:
                code = int(path.split('/')[2])
            except (IndexError, ValueError):
                code = 404
            if code not in KNOWN_CODES:
                code = 404
            if code in (301, 302):
                self.send_response(code)
                self.send_header('Location', '/status/200')
                self.end_headers()
                return
            self.send_response(code)
            self.send_header('Content-Length', '2')
            self.end_headers()
            if method == 'GET':
                self.wfile.write(b'ok')
            return

        if path == '/head-unsupported':
            if method == 'HEAD':
                self.send_response(405)
                self.end_headers()
            else:
                self.send_response(200)
                self.send_header('Content-Length', '2')
                self.end_headers()
                self.wfile.write(b'ok')
            return

        if path.startswith('/slow/'):
            try:
                ms = int(path.split('/')[2])
            except (IndexError, ValueError):
                ms = 0
            time.sleep(ms / 1000)
            self.send_response(200)
            self.send_header('Content-Length', '2')
            self.end_headers()
            if method == 'GET':
                self.wfile.write(b'ok')
            return

        if path == '/redirect-loop':
            self.send_response(302)
            self.send_header('Location', '/redirect-loop')
            self.end_headers()
            return

        self.send_response(404)
        self.send_header('Content-Length', '2')
        self.end_headers()
        if method == 'GET':
            self.wfile.write(b'ok')

    def log_message(self, fmt, *args):
        pass


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    # Needed for realistic concurrency benchmarking: the stdlib HTTPServer
    # is single-threaded and would serialize every request regardless of
    # how many the client fires at once, making "max concurrent requests"
    # and "does the server-side concurrency cap actually engage" tests
    # meaningless (everything would appear sequential no matter what).
    daemon_threads = True


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8899
    server = ThreadingHTTPServer(('0.0.0.0', port), Handler)
    print(f'fixture server listening on 0.0.0.0:{port}', flush=True)
    server.serve_forever()
