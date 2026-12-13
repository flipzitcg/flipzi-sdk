"""A local stand-in for data.flipzi.io that replays recorded responses (fixtures/*.json at the repo root).

A request matches a fixture when method and path are equal and every query
parameter the fixture was recorded with has the same value. `err-*` fixtures are
never matched automatically. Tests queue one-off replies with `enqueue`, or take
over a path with `route`.
"""
from __future__ import annotations

import json
import threading
from collections import defaultdict, deque
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Deque, Dict, List, Optional
from urllib.parse import parse_qsl, unquote, urlsplit

FIXTURES = Path(__file__).resolve().parent.parent.parent / "fixtures"

# The recordings came from a run without the quota service; metered responses carry these.
QUOTA_HEADERS = {
    "x-quota-limit": "250000",
    "x-quota-remaining": "249876",
    "x-quota-period": "2026-10",
    "x-quota-scope": "account",
    "x-ratelimit-limit": "300",
    "x-ratelimit-remaining": "299",
    "x-ratelimit-reset": "1793200000",
}


def load_fixtures() -> Dict[str, Dict[str, Any]]:
    return {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in FIXTURES.glob("*.json")}


def fixture(name: str) -> Dict[str, Any]:
    return load_fixtures()[name]

def _json_or_raw(raw: str) -> Any:
    """The parsed JSON body, or the raw text when it is not JSON (a multipart upload)."""
    if not raw:
        return None
    try:
        return json.loads(raw)
    except ValueError:
        return raw

@dataclass
class Seen:
    method: str
    path: str
    raw_path: str
    query: Dict[str, str]
    headers: Dict[str, str]
    body: Any

@dataclass
class Reply:
    status: int
    body: Any = None
    headers: Dict[str, str] = field(default_factory=dict)
    raw: Optional[str] = None

class MockServer:
    def __init__(self) -> None:
        self.fixtures = load_fixtures()
        self.seen: List[Seen] = []
        self.queues: Dict[str, Deque[Reply]] = defaultdict(deque)
        self.routes: Dict[str, Callable[[Seen], Reply]] = {}
        mock = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args: Any) -> None:
                pass

            def do_GET(self) -> None:
                mock._handle(self)

            do_POST = do_GET
            do_PATCH = do_GET
            do_DELETE = do_GET

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self._server.server_address[1]}"
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._server.shutdown()
        self._server.server_close()

    def reset(self) -> None:
        self.seen.clear()
        self.queues.clear()
        self.routes.clear()

    def enqueue(self, route: str, *replies: Reply) -> None:
        self.queues[route].extend(replies)

    def route(self, route: str, handler: Callable[[Seen], Reply]) -> None:
        self.routes[route] = handler

    def _handle(self, h: BaseHTTPRequestHandler) -> None:
        length = int(h.headers.get("content-length") or 0)
        raw = h.rfile.read(length).decode("utf-8") if length else ""
        u = urlsplit(h.path)
        seen = Seen(
            method=h.command,
            path=unquote(u.path),
            raw_path=u.path,
            query=dict(parse_qsl(u.query)),
            headers={k.lower(): v for k, v in h.headers.items()},
            body=_json_or_raw(raw),
        )
        self.seen.append(seen)
        key = f"{seen.method} {seen.path}"
        reply: Optional[Reply] = None
        if self.queues.get(key):
            reply = self.queues[key].popleft()
        elif key in self.routes:
            reply = self.routes[key](seen)
        if reply is None:
            f = self._match(seen)
            if f is not None:
                headers = {**(QUOTA_HEADERS if f["status"] < 300 else {}), **f["headers"]}
                reply = Reply(f["status"], f["body"], headers)
            else:
                reply = Reply(404, {"error": {"code": "NOT_FOUND", "message": "Endpoint not found.", "details": {}, "request_id": "mock"}})
        payload = (reply.raw if reply.raw is not None else ("" if reply.body is None else json.dumps(reply.body))).encode()
        h.send_response(reply.status)
        headers = {"content-type": "application/json", **reply.headers}
        for k, v in headers.items():
            h.send_header(k, v)
        h.send_header("content-length", str(len(payload)))
        h.end_headers()
        h.wfile.write(payload)

    def _match(self, req: Seen) -> Optional[Dict[str, Any]]:
        best, best_score = None, -1
        for name, f in self.fixtures.items():
            if name.startswith("err-"):
                continue
            r = f["request"]
            if r["method"] != req.method or r["path"] != req.path:
                continue
            q = r["query"] or {}
            if not all(req.query.get(k) == v for k, v in q.items()):
                continue
            if len(q) > best_score:
                best, best_score = f, len(q)
        return best
