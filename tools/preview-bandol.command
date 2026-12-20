#!/bin/zsh
# Double-click in Finder to preview the current checkout on this Mac.
cd -- "${0:A:h}/../site" || exit 1
exec python3 - <<'PY'
import errno
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess

page = Path("bandol/3d/index.html")
if not page.is_file():
    raise SystemExit(f"Missing {page.resolve()}")

def listen(port):
    return ThreadingHTTPServer(("127.0.0.1", port), SimpleHTTPRequestHandler)

try:
    server = listen(8781)
except OSError as error:
    if error.errno != errno.EADDRINUSE:
        raise
    server = listen(0)  # Let macOS pick a free port if another preview is running.

with server:
    url = f"http://127.0.0.1:{server.server_port}/bandol/3d/"
    print(f"Bandol 3D · {url}\nKeep this window open. Press Control-C to stop.", flush=True)
    subprocess.run(["/usr/bin/open", url], check=False)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
PY
