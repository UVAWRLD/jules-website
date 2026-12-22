"""Static server for the site (site/), plus a drop box for frame grabs.

Same as python -m http.server, with one addition: POST /_grab with a data URL in the body
writes it to tools/grabs/<name>.png. That lets a page hand back exactly what the GPU drew,
at full resolution, so renders can be judged without a screenshot of a screenshot.

    python3 tools/devserver.py [port]

It serves site/ at the root, with clean URLs as on Vercel (/timeline serves timeline.html), and
this tools/ folder under /tools/, so tools/crow-preview.html can load the site's scripts.
"""
import base64, http.server, pathlib, socketserver, sys

TOOLS = pathlib.Path(__file__).resolve().parent
ROOT = TOOLS.parent / "site"
GRABS = TOOLS / "grabs"


class Handler(http.server.SimpleHTTPRequestHandler):
    timeout = 30  # let go of a connection a browser opened and never used

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def do_GET(self):
        # clean URLs, as on Vercel: /timeline serves timeline.html
        path = self.path.split("?", 1)[0]
        if path != "/" and "." not in path.rsplit("/", 1)[-1] and (ROOT / (path.lstrip("/") + ".html")).is_file():
            self.path = path + ".html" + (self.path[len(path):] if "?" in self.path else "")
        return super().do_GET()

    def translate_path(self, path):
        # /tools/... comes from this folder rather than from site/
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean.startswith("/tools/"):
            return str(TOOLS / clean[len("/tools/"):])
        return super().translate_path(path)

    def do_POST(self):
        if not self.path.startswith("/_grab"):
            return self.send_error(404)
        name = self.path.split("?", 1)[-1] or "grab"
        body = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode()
        data = body.split(",", 1)[-1]
        GRABS.mkdir(parents=True, exist_ok=True)
        out = GRABS / (name.replace("/", "_") + ".png")
        out.write_bytes(base64.b64decode(data))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(str(out).encode())

    def log_message(self, *a):
        pass


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765


class Server(socketserver.ThreadingTCPServer):
    # One thread a request. Answering one at a time, a single idle connection (browsers keep spare ones
    # open) held up every other file, and pages froze part loaded.
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 128


with Server(("", port), Handler) as httpd:
    print(f"serving {ROOT} on http://localhost:{port}  (POST /_grab?name saves a PNG)")
    httpd.serve_forever()
