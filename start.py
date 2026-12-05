import argparse
import os
import sys
import webbrowser
from http.client import HTTPException
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from app_files import DEBIAN_IMAGE, open_regular, prepare_debian_image, public_assets


class AppHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".wasm": "application/wasm",
    }

    def send_head(self):
        path = self.path.partition("?")[0]
        if path == "/":
            path = "/index.html"
        if path not in self.server.assets:
            self.send_error(404)
            return None
        name = path[1:]
        try:
            stream = open_regular(self.server.app_root, name)
        except OSError:
            self.send_error(404)
            return None
        try:
            info = os.fstat(stream.fileno())
            self.send_response(200)
            self.send_header("Content-Type", self.guess_type(name))
            self.send_header("Content-Length", str(info.st_size))
            self.send_header("Last-Modified", self.date_time_string(info.st_mtime))
            self.end_headers()
            return stream
        except BaseException:
            stream.close()
            raise


def main():
    parser = argparse.ArgumentParser(description="Open Your Intelligence in your browser.")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")

    address = "127.0.0.1"
    url = f"http://{address}:{args.port}/"
    root = Path(__file__).resolve().parent
    assets = {"/" + name for name in public_assets(root)}
    try:
        server = ThreadingHTTPServer((address, args.port), AppHandler)
    except OSError as error:
        parser.exit(1, f"Could not start at {url} ({error.strerror}). Try a different --port.\n")

    with server:
        try:
            prepare_debian_image(root)
        except (OSError, HTTPException) as error:
            assets.discard("/" + DEBIAN_IMAGE)
            print(f"Could not prepare the Debian image ({error}). Using CPU fallback.", file=sys.stderr)

        server.app_root = root
        server.assets = assets
        print(f"Local chat is running at {url}\nPress Ctrl+C to stop.", flush=True)
        Thread(target=webbrowser.open, args=(url,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
