"""Light Vision manager.

GET /status never starts llama-server. POST /analyze and POST /restart can
start it, and only after the LLM guard reports idle.
"""

import json
import os
import socket
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from vision_supervisor import ProcessView, VisionSupervisor

DEV = "/home/a2katsu2/style-dna-service-t2/scripts/run_vision_dev.sh"

ROOT = Path(__file__).resolve().parent
POLICY = ROOT / "runtime" / "policy.json"
HOST = "127.0.0.1"
PORT = 18464
MODEL_DIR = Path("/home/a2katsu2/models/qwen3.5-9b-gguf")
MODEL_FILES = (
    MODEL_DIR / "Qwen3.5-9B-Q8_0.gguf",
    MODEL_DIR / "mmproj-F16.gguf",
)
LLAMA_PORT = 8010
PID_FILE = Path("/tmp/style_dna_dev/llama.pid")


def describe_files(paths) -> list:
    found = []
    for raw in paths:
        path = Path(raw)
        if path.is_file():
            found.append({"name": path.name, "path": str(path), "bytes": path.stat().st_size, "missing": False})
        else:
            found.append({"name": path.name, "path": str(path), "bytes": None, "missing": True})
    return found


def probe_vision_process(pid_file: Path = PID_FILE, port: int = LLAMA_PORT) -> ProcessView:
    """Read an existing process. Do not launch one."""
    pid = 0
    try:
        pid = int(pid_file.read_text(encoding="utf-8").strip() or "0")
    except (OSError, ValueError):
        pid = 0
    running = pid > 0 and Path(f"/proc/{pid}").exists()
    rss = 0
    if running:
        try:
            for line in Path(f"/proc/{pid}/status").read_text(encoding="utf-8").splitlines():
                if line.startswith("VmRSS:"):
                    rss = int(line.split()[1]) * 1024
        except (OSError, ValueError, IndexError):
            rss = 0
    port_open = False
    try:
        with socket.create_connection(("127.0.0.1", port), 0.2):
            port_open = True
    except OSError:
        port_open = False
    if not running and not port_open:
        return ProcessView()
    return ProcessView(
        running=True,
        sleeping=running and not port_open,
        port_open=port_open,
        host_rss_bytes=rss,
        gpu_measured=False,
    )


def guard_idle() -> bool:
    import sys
    sys.path.insert(0, "/home/a2katsu2/style-dna-service-t2")
    from style_dna_dgx1.llm_guard import Qwen4PriorityGuard
    return Qwen4PriorityGuard().check_idle().idle


class Handler(BaseHTTPRequestHandler):
    supervisor = None

    def log_message(self, fmt, *args):
        return

    def _send(self, code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path != "/status":
            self._send(404, {"error": "not_found"})
            return
        self.supervisor.observe(probe_vision_process())
        payload = self.supervisor.status()
        payload["model_files"] = describe_files(MODEL_FILES)
        payload["studios"] = {"gemma": "not_probed", "imagination": "not_probed"}
        self._send(200, payload)

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            data = json.loads(raw.decode("utf-8") or "{}")
        except json.JSONDecodeError:
            self._send(400, {"error": "bad_json"})
            return
        if self.path == "/mode":
            try:
                self.supervisor.set_mode(str(data.get("mode", "")))
            except ValueError as exc:
                self._send(400, {"error": str(exc)})
                return
            self._send(200, self.supervisor.status())
            return
        if self.path == "/idle":
            try:
                self.supervisor.set_idle_seconds(int(data.get("idle_seconds", 0)))
            except (TypeError, ValueError) as exc:
                self._send(400, {"error": str(exc), "woke": False})
                return
            self._send(200, self.supervisor.status())
            return
        if self.path == "/cancel":
            self._send(200, self.supervisor.cancel())
            return
        if self.path == "/restart":
            self._send(200, self.supervisor.restart())
            return
        if self.path == "/analyze":
            self._send(200, self.supervisor.request_analysis())
            return
        if self.path == "/delete-model":
            result = self.supervisor.delete_model(str(data.get("path", "")), bool(data.get("confirm")))
            self._send(200, result)
            return
        self._send(404, {"error": "not_found"})


def _script(cmd: str) -> None:
    env = os.environ.copy()
    idle = Handler.supervisor.policy.idle_seconds if Handler.supervisor else 180
    env["STYLE_DNA_SLEEP_IDLE"] = str(idle)
    subprocess.run([DEV, cmd], check=True, env=env)

def main():
    Handler.supervisor = VisionSupervisor(POLICY, guard_idle, lambda: _script("start"), lambda: _script("stop"))
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    server.serve_forever()


if __name__ == "__main__":
    main()
