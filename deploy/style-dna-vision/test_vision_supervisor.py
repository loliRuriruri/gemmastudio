import tempfile
import unittest
from pathlib import Path

from vision_manager import describe_files
from vision_supervisor import Policy, ProcessView, VisionSupervisor


class VisionSupervisorTest(unittest.TestCase):
    def make(self, idle=True):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        path = Path(root.name) / "policy.json"
        started = []
        stopped = []
        sup = VisionSupervisor(path, lambda: idle, lambda: started.append(1), lambda: stopped.append(1))
        return sup, path, started, stopped

    def test_boot_does_not_load_model(self):
        sup, _, started, _ = self.make()
        self.assertEqual(sup.state, "STANDBY")
        self.assertFalse(sup.model_loaded)
        self.assertEqual(started, [])
        self.assertFalse(sup.status()["woke"])

    def test_off_persists_and_does_not_stop_the_shared_llm(self):
        sup, path, started, stopped = self.make()
        sup.set_mode("off")
        again = VisionSupervisor(path, lambda: True)
        self.assertEqual(again.state, "DISABLED")
        self.assertEqual(again.request_analysis()["reason"], "disabled")
        self.assertEqual(started, [])
        self.assertEqual(stopped, [])

    def test_busy_llm_fail_closed_without_start(self):
        sup, _, started, _ = self.make(idle=False)
        result = sup.request_analysis()
        self.assertEqual(result["reason"], "llm_busy")
        self.assertEqual(sup.state, "PREEMPTED")
        self.assertEqual(started, [])

    def test_guard_exception_fail_closed(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        def boom():
            raise RuntimeError("metrics down")
        sup = VisionSupervisor(Path(root.name) / "policy.json", boom)
        result = sup.request_analysis()
        self.assertEqual(result["reason"], "guard_unavailable")
        self.assertEqual(sup.state, "ERROR")

    def test_idle_analysis_does_not_start_a_dedicated_server(self):
        sup, _, started, stopped = self.make()
        result = sup.request_analysis()
        self.assertFalse(result["ok"])
        self.assertEqual(result["reason"], "shared_llm_reuse")
        self.assertFalse(result["woke"])
        self.assertEqual(started, [])
        self.assertEqual(stopped, [])

    def test_sleep_is_not_a_full_stop(self):
        sup, _, _, _ = self.make()
        state = sup.observe(ProcessView(running=True, sleeping=True, gpu_bytes=0, host_rss_bytes=4096))
        self.assertEqual(state, "SLEEPING")
        stopped = sup.observe(ProcessView(running=False, sleeping=False, gpu_bytes=0, host_rss_bytes=0))
        self.assertEqual(stopped, "STANDBY")
        self.assertFalse(sup.model_loaded)

    def test_delete_requires_confirmation_and_protects_shared_files(self):
        sup, _, _, _ = self.make()
        self.assertEqual(sup.delete_model("/models/Qwen3.5-9B-Q8_0.gguf", False)["error"], "confirmation_required")
        self.assertEqual(sup.delete_model("/home/a2katsu2/engines/llama.cpp-qwen4/build/bin/llama-server", True)["error"], "shared_model_protected")
        held = sup.delete_model("/models/Qwen3.5-9B-Q8_0.gguf", True)
        self.assertEqual(held["error"], "delete_not_executed")

    def test_idle_default(self):
        self.assertEqual(Policy().idle_seconds, 180)

    def test_idle_setting_persists_without_starting(self):
        sup, path, started, _ = self.make()
        self.assertEqual(sup.set_idle_seconds(240), 240)
        again = VisionSupervisor(path, lambda: True)
        self.assertEqual(again.policy.idle_seconds, 240)
        self.assertEqual(started, [])
        with self.assertRaises(ValueError):
            sup.set_idle_seconds(10)

    def test_cancel_does_not_stop_the_shared_llm(self):
        sup, _, started, stopped = self.make()
        result = sup.cancel()
        self.assertFalse(result["stop_requested"])
        self.assertFalse(result["confirmed"])
        self.assertEqual(result["woke"], False)
        self.assertEqual(result["reason"], "use_extract_cancel")
        self.assertEqual(started, [])
        self.assertEqual(stopped, [])
        self.assertEqual(sup.observe(ProcessView(running=False)), "STANDBY")

    def test_restart_never_starts_or_stops_a_server(self):
        busy, _, started, stopped = self.make(idle=False)
        blocked = busy.restart()
        self.assertEqual(blocked["reason"], "llm_busy")
        idle, _, started_idle, stopped_idle = self.make(idle=True)
        reused = idle.restart()
        self.assertEqual(reused["reason"], "shared_llm_reuse")
        self.assertFalse(reused["woke"])
        self.assertEqual(started, [])
        self.assertEqual(stopped, [])
        self.assertEqual(started_idle, [])
        self.assertEqual(stopped_idle, [])

    def test_describe_files_reports_missing_without_creating_them(self):
        missing = describe_files([Path(tempfile.gettempdir()) / "style-dna-missing-model.gguf"])
        self.assertTrue(missing[0]["missing"])
        self.assertIsNone(missing[0]["bytes"])


if __name__ == "__main__":
    unittest.main()
