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

    def test_off_persists_and_does_not_auto_start(self):
        sup, path, started, _ = self.make()
        sup.set_mode("off")
        again = VisionSupervisor(path, lambda: True)
        self.assertEqual(again.state, "DISABLED")
        self.assertEqual(again.request_analysis()["reason"], "disabled")
        self.assertEqual(started, [])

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

    def test_idle_analysis_starts_once(self):
        sup, _, started, _ = self.make()
        result = sup.request_analysis()
        self.assertTrue(result["ok"])
        self.assertEqual(started, [1])
        self.assertEqual(sup.state, "ANALYZING")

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

    def test_cancel_does_not_claim_the_gpu_stopped(self):
        sup, _, _, stopped = self.make()
        sup.request_analysis()
        result = sup.cancel()
        self.assertTrue(result["stop_requested"])
        self.assertFalse(result["confirmed"])
        self.assertEqual(result["woke"], False)
        self.assertEqual(stopped, [1])
        self.assertEqual(sup.state, "ANALYZING")
        self.assertEqual(sup.observe(ProcessView(running=False)), "STANDBY")

    def test_restart_is_blocked_while_the_llm_is_busy(self):
        sup, _, started, stopped = self.make(idle=False)
        result = sup.restart()
        self.assertEqual(result["reason"], "llm_busy")
        self.assertEqual(started, [])
        self.assertEqual(stopped, [])

    def test_describe_files_reports_missing_without_creating_them(self):
        missing = describe_files([Path(tempfile.gettempdir()) / "style-dna-missing-model.gguf"])
        self.assertTrue(missing[0]["missing"])
        self.assertIsNone(missing[0]["bytes"])


if __name__ == "__main__":
    unittest.main()
