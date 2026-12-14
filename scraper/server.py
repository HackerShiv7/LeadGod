"""
Scrapling sidecar for LeadGod (https://github.com/D4Vinci/Scrapling, BSD-3-Clause).

A tiny internal HTTP service: POST /fetch {"url": "..."} -> {"status", "final_url", "content_type", "html"}.
It is reachable only on the compose network (no published port). It refuses private, loopback and
link-local addresses and re-checks every redirect hop, the same rule the web app applies.
Plain HTTP fetching with browser-like TLS and headers: no browser is started, so memory stays small.
"""
import ipaddress
import json
import os
import socket
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urljoin, urlparse

from scrapling.fetchers import Fetcher

MAX_BYTES = int(os.environ.get("SCRAPER_MAX_BYTES", "1500000"))
TIMEOUT = int(os.environ.get("SCRAPER_TIMEOUT", "20"))
PORT = int(os.environ.get("SCRAPER_PORT", "8765"))


def assert_public(url: str) -> None:
    u = urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        raise ValueError("Only http(s) URLs are allowed")
    host = u.hostname
    if host == "localhost" or host.endswith((".local", ".internal")):
        raise ValueError("Private host blocked")
    for info in socket.getaddrinfo(host, None):
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
            raise ValueError("Host resolves to a private address")


def body_of(page) -> str:
    raw = getattr(page, "body", None)
    if isinstance(raw, (bytes, bytearray)):
        enc = getattr(page, "encoding", None) or "utf-8"
        return bytes(raw[:MAX_BYTES]).decode(enc, errors="replace")
    if isinstance(raw, str):
        return raw[:MAX_BYTES]
    return str(getattr(page, "html_content", ""))[:MAX_BYTES]


def fetch(url: str) -> dict:
    for _ in range(4):
        assert_public(url)
        page = Fetcher.get(url, stealthy_headers=True, follow_redirects=False, timeout=TIMEOUT)
        status = int(getattr(page, "status", 0) or 0)
        headers = getattr(page, "headers", {}) or {}
        loc = headers.get("location") or headers.get("Location")
        if 300 <= status < 400 and loc:
            url = urljoin(url, loc)
            continue
        ctype = headers.get("content-type") or headers.get("Content-Type") or ""
        return {"status": status, "final_url": url, "content_type": ctype, "html": body_of(page)}
    raise ValueError("Too many redirects")


class Handler(BaseHTTPRequestHandler):
    def _send(self, code: int, obj: dict) -> None:
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):  # health check
        self._send(200, {"ok": True}) if self.path == "/health" else self._send(404, {"error": "not found"})

    def do_POST(self):
        if self.path not in ("/fetch", "/places"):
            return self._send(404, {"error": "not found"})
        try:
            n = int(self.headers.get("content-length", "0"))
            body = json.loads(self.rfile.read(min(n, 4096)) or b"{}")
            if self.path == "/places":
                from places import places  # imported on first use so /fetch starts fast
                return self._send(200, places(body.get("bbox") or [], str(body.get("pattern", "")), body.get("limit", 40),
                                              body.get("min_confidence", 0.4), body.get("country"), bool(body.get("ordered", True))))
            url = str(body.get("url", ""))
            self._send(200, fetch(url))
        except ValueError as e:
            self._send(400, {"error": str(e)})
        except Exception as e:  # network errors, timeouts
            self._send(502, {"error": f"{type(e).__name__}: {str(e)[:200]}"})

    def log_message(self, *a):  # keep container logs quiet
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
