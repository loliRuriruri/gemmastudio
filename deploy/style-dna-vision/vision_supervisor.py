"""Style DNA Vision supervisor.

The manager process does not load the vision model. A persisted policy of
"off" stays off across restarts. Auto standby loads the model only when an
analysis request arrives, and only after the active LLM guard is idle.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional

STATES = (
    "DISABLED",
    "STANDBY",
    "STARTING",
    "READY",
    "ANALYZING",
    "PREEMPTED",
    "SLEEPING",
    "ERROR",
)
SHARED_MODEL_MARKERS = ("llama.cpp-qwen4", "qwen4", "Qwen4")


@dataclass
class Policy:
    mode: str = "auto"
    idle_seconds: int = 180

    @classmethod
    def load(cls, path: Path) -> "Policy":
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return cls()
        mode = data.get("mode", "auto")
        if mode not in ("auto", "off"):
            mode = "auto"
        idle = int(data.get("idle_seconds", 180))
        if idle < 30 or idle > 3600:
            idle = 180
        return cls(mode=mode, idle_seconds=idle)

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"mode": self.mode, "idle_seconds": self.idle_seconds}, indent=2) + "\n", encoding="utf-8")


@dataclass
class ProcessView:
    running: bool = False
    sleeping: bool = False
    port_open: bool = False
    gpu_bytes: int = 0
    host_rss_bytes: int = 0
    gpu_measured: bool = False
    error: str = ""


class VisionSupervisor:
    def __init__(self, policy_path: Path, guard_idle: Callable[[], bool], starter: Optional[Callable[[], None]] = None, stopper: Optional[Callable[[], None]] = None):
        self.policy_path = policy_path
        self.guard_idle = guard_idle
        self.starter = starter or (lambda: None)
        self.stopper = stopper or (lambda: None)
        self.policy = Policy.load(policy_path)
        self.state = "DISABLED"
        self.detail = ""
        self.model_loaded = False
        self.last_view = ProcessView()
        self.on_boot()

    def on_boot(self) -> str:
        self.model_loaded = False
        if self.policy.mode == "off":
            self.state = "DISABLED"
            self.detail = "persisted off"
        else:
            self.state = "STANDBY"
            self.detail = "manager only"
        return self.state

    def set_mode(self, mode: str) -> str:
        if mode not in ("auto", "off"):
            raise ValueError("mode must be auto or off")
        self.policy.mode = mode
        self.policy.save(self.policy_path)
        if mode == "off":
            self.stopper()
            self.model_loaded = False
            self.state = "DISABLED"
            self.detail = "operator off"
        else:
            self.state = "STANDBY"
            self.detail = "auto standby"
        return self.state

    def set_idle_seconds(self, seconds: int) -> int:
        value = int(seconds)
        if value < 30 or value > 3600:
            raise ValueError("idle_seconds out of range")
        self.policy.idle_seconds = value
        self.policy.save(self.policy_path)
        return value

    def cancel(self) -> dict:
        """Ask the model process to stop. This return does not prove the GPU is idle."""
        self.stopper()
        self.detail = "stop requested; process not confirmed"
        return {
            "ok": True,
            "stop_requested": True,
            "confirmed": False,
            "state": self.state,
            "woke": False,
        }

    def restart(self) -> dict:
        if self.policy.mode == "off" or self.state == "DISABLED":
            return self._deny("disabled")
        try:
            idle = bool(self.guard_idle())
        except Exception as exc:
            self.state = "ERROR"
            self.detail = type(exc).__name__
            return self._deny("guard_unavailable")
        if not idle:
            self.state = "PREEMPTED"
            self.detail = "active llm"
            return self._deny("llm_busy")
        self.stopper()
        self.state = "STARTING"
        self.detail = "restart requested"
        try:
            self.starter()
        except Exception as exc:
            self.state = "ERROR"
            self.detail = type(exc).__name__
            return self._deny("start_failed")
        return {"ok": True, "state": self.state, "woke": True, "confirmed": False}

    def request_analysis(self) -> dict:
        if self.policy.mode == "off" or self.state == "DISABLED":
            return self._deny("disabled")
        try:
            idle = bool(self.guard_idle())
        except Exception as exc:
            self.state = "ERROR"
            self.detail = type(exc).__name__
            return self._deny("guard_unavailable")
        if not idle:
            self.state = "PREEMPTED"
            self.detail = "active llm"
            return self._deny("llm_busy")
        self.state = "STARTING"
        try:
            self.starter()
        except Exception as exc:
            self.state = "ERROR"
            self.detail = type(exc).__name__
            return self._deny("start_failed")
        self.model_loaded = True
        self.state = "ANALYZING"
        self.detail = "analysis accepted"
        return {"ok": True, "state": self.state, "woke": True}

    def observe(self, view: ProcessView) -> str:
        self.last_view = view
        if self.policy.mode == "off":
            self.state = "DISABLED"
            return self.state
        if view.error:
            self.state = "ERROR"
            self.detail = view.error
            return self.state
        if view.running and view.sleeping:
            self.state = "SLEEPING"
            self.detail = f"gpu={view.gpu_bytes} rss={view.host_rss_bytes}"
            self.model_loaded = view.gpu_bytes > 0 or view.host_rss_bytes > 0
            return self.state
        if view.running:
            self.state = "READY"
            self.model_loaded = True
            self.detail = "port open" if view.port_open else "process running"
            return self.state
        self.model_loaded = False
        self.state = "STANDBY"
        self.detail = "process stopped"
        return self.state

    def delete_model(self, path: str, confirmed: bool) -> dict:
        if not confirmed:
            return {"ok": False, "error": "confirmation_required"}
        lowered = path.replace("\\", "/").lower()
        if any(marker.lower() in lowered for marker in SHARED_MODEL_MARKERS):
            return {"ok": False, "error": "shared_model_protected"}
        if self.state not in ("DISABLED", "STANDBY"):
            return {"ok": False, "error": "service_running"}
        if "qwen3.5-9b" not in lowered:
            return {"ok": False, "error": "path_not_vision_model"}
        return {"ok": False, "error": "delete_not_executed", "would_delete": path}

    def status(self) -> dict:
        return {
            "state": self.state,
            "mode": self.policy.mode,
            "idle_seconds": self.policy.idle_seconds,
            "model_loaded": self.model_loaded,
            "detail": self.detail,
            "woke": False,
            "process_running": self.last_view.running,
            "port_open": self.last_view.port_open,
            "gpu_bytes": self.last_view.gpu_bytes,
            "host_rss_bytes": self.last_view.host_rss_bytes,
            "gpu_measured": self.last_view.gpu_measured,
        }

    def _deny(self, reason: str) -> dict:
        return {"ok": False, "state": self.state, "reason": reason, "woke": self.state == "STARTING"}
