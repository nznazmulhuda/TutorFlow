"""Serve only the isolated Expo fixture with history fallback for known routes."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit


class FixtureHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory="apps/mobile/dist-profile-fixture", **kwargs)

    def do_GET(self):  # noqa: N802 - HTTP handler method name
        route = urlsplit(self.path).path.rstrip("/")
        if route in {"/sign-in", "/workspace", "/workspace/more", "/workspace/students"}:
            self.path = "/index.html"
        return super().do_GET()


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 4174), FixtureHandler) as server:
        server.serve_forever()
