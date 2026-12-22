#!/usr/bin/env python3
"""SightSyncer helper: lets the SightSyncer page read and save War Thunder sights.

Run it, then press "Connect" on https://furro404.github.io/SightSyncer/
It listens only on this computer, answers only that page, and can write only
sight settings and sight files. Press Ctrl+C to stop it.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

PORT = 47811
ORIGIN = "https://furro404.github.io"
READ = re.compile(r"lastlogin\.blk|\d+/production/(global\.blk|UserSights/(all_tanks|tank_sight_presets)/[^/\\]+\.blk)")
WRITE = re.compile(r"\d+/production/(global\.blk|UserSights/all_tanks/[^/\\:*?\"<>|\x00-\x1f]+\.blk)")
LIMIT = 64 * 1024 * 1024


def find_saves():
    home = Path.home()
    places = [
        home / ".var/app/com.valvesoftware.Steam/.config/WarThunder/Saves",
        home / ".config/WarThunder/Saves",
        home / "Documents/My Games/WarThunder/Saves",
        home / "OneDrive/Documents/My Games/WarThunder/Saves",
    ]
    found = [p for p in places if (p / "lastlogin.blk").is_file()]
    return max(found, key=lambda p: (p / "lastlogin.blk").stat().st_mtime, default=None)


def game_running():
    if sys.platform == "win32":
        out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq aces.exe", "/NH"], capture_output=True, text=True).stdout
        return "aces.exe" in out.lower()
    if os.path.isdir("/proc"):
        for pid in filter(str.isdigit, os.listdir("/proc")):
            try:
                if Path("/proc", pid, "comm").read_text().strip() == "aces":
                    return True
            except OSError:
                pass
        return False
    return subprocess.run(["pgrep", "-x", "aces"], capture_output=True).returncode == 0


class Handler(BaseHTTPRequestHandler):
    server_version = "SightSyncer"

    def allowed(self):
        # The Host check stops other sites that point their own name at 127.0.0.1.
        return (self.headers.get("Origin") == self.server.origin
                and self.headers.get("Host") in (f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"))

    def answer(self, code, body=b"", kind="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Access-Control-Allow-Origin", self.server.origin)
        self.send_header("Vary", "Origin")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        if self.command == "OPTIONS":
            self.send_header("Access-Control-Allow-Methods", "GET, PUT")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()
        self.wfile.write(body)

    def target(self, rule):
        name = parse_qs(urlsplit(self.path).query).get("path", [""])[0]
        if not rule.fullmatch(name) or ".." in name.split("/"):
            return None
        path = self.server.saves / name
        root = self.server.saves.resolve()
        return path if root in path.resolve().parents else None

    def do_OPTIONS(self):
        self.answer(204 if self.allowed() else 403)

    def do_GET(self):
        if not self.allowed():
            return self.answer(403, {"error": "This page may not use the helper."})
        route = urlsplit(self.path).path
        if route == "/status":
            return self.answer(200, {"running": game_running()})
        if route == "/files":
            out = []
            for p in self.server.saves.rglob("*.blk"):
                name = p.relative_to(self.server.saves).as_posix()
                if READ.fullmatch(name) and p.is_file():
                    out.append({"path": name, "modified": int(p.stat().st_mtime * 1000)})
            return self.answer(200, out)
        if route == "/file":
            p = self.target(READ)
            if p and p.is_file():
                return self.answer(200, p.read_bytes(), "application/octet-stream")
        self.answer(404, {"error": "Not found."})

    def do_PUT(self):
        size = int(self.headers.get("Content-Length") or 0)
        if not self.allowed() or not 0 < size <= LIMIT:
            self.close_connection = True
            return self.answer(403, {"error": "This request is not allowed."})
        data = self.rfile.read(size)
        p = self.target(WRITE)
        if urlsplit(self.path).path != "/file" or not p or len(data) != size:
            return self.answer(404, {"error": "This file may not be written."})
        settings = p.name == "global.blk" and p.parent.name == "production"
        if settings and not p.is_file():
            return self.answer(404, {"error": "This account has no settings file."})
        if game_running():
            return self.answer(409, {"error": "War Thunder is running."})
        if settings:
            p.with_name("global.blk.bak-" + time.strftime("%Y%m%d-%H%M%S")).write_bytes(p.read_bytes())
        elif p.exists():
            return self.answer(200, {"kept": True})
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_name(p.name + ".tmp")
        tmp.write_bytes(data)
        os.replace(tmp, p)
        print("Saved", p, flush=True)
        self.answer(200, {"saved": True})

    def log_message(self, *args):
        pass


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--saves", type=Path, help="the War Thunder Saves folder, if it is not found")
    a.add_argument("--origin", default=ORIGIN, help=argparse.SUPPRESS)
    a.add_argument("--port", type=int, default=PORT, help=argparse.SUPPRESS)
    a = a.parse_args()
    saves = a.saves or find_saves()
    if not saves or not saves.is_dir():
        sys.exit("The War Thunder Saves folder was not found. Run: python3 helper.py --saves /path/to/Saves")
    try:
        server = ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    except OSError:
        sys.exit("The helper is already running, or another program uses its port.")
    server.saves, server.origin = saves, a.origin
    print(f"SightSyncer helper is ready.\nFolder: {saves}\nPress Connect on {ORIGIN}/SightSyncer/ (Ctrl+C stops the helper)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()


if __name__ == "__main__":
    main()
