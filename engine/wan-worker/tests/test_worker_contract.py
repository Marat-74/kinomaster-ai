import ast
import unittest
from pathlib import Path

APP_PATH = Path(__file__).resolve().parents[1] / "app.py"
SOURCE = APP_PATH.read_text(encoding="utf-8")
TREE = ast.parse(SOURCE)


class WanWorkerContractTests(unittest.TestCase):
    def test_uses_official_ti2v_diffusers_pipeline_components(self):
        self.assertIn("from diffusers import AutoencoderKLWan, WanPipeline", SOURCE)
        self.assertNotIn("WanImageToVideoPipeline", SOURCE)
        self.assertIn('MODEL_ID = os.getenv("KINOMASTER_MOTION_MODEL", "Wan-AI/Wan2.2-TI2V-5B-Diffusers")', SOURCE)

    def test_reference_image_is_passed_to_wan_image_to_video_call(self):
        render = next(node for node in TREE.body if isinstance(node, ast.FunctionDef) and node.name == "render_video")
        calls = [
            node for node in ast.walk(render)
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "pipe"
        ]
        self.assertEqual(len(calls), 1)
        keywords = {item.arg for item in calls[0].keywords}
        self.assertIn("image", keywords)
        self.assertIn("prompt", keywords)
        self.assertIn("num_frames", keywords)

    def test_jobs_are_persisted_and_queued_jobs_resume(self):
        self.assertIn("CREATE TABLE IF NOT EXISTS motion_jobs", SOURCE)
        self.assertIn("asyncio.create_task(run_job(row[\"id\"]))", SOURCE)
        self.assertIn("UPDATE motion_jobs", SOURCE)
        self.assertIn("sqlite3.connect(DB_PATH", SOURCE)

    def test_interrupted_generation_is_not_reported_as_ready(self):
        self.assertIn("WHERE status='generating'", SOURCE)
        self.assertIn("GPU worker restarted during generation", SOURCE)
        self.assertIn("status='failed'", SOURCE)

    def test_no_external_video_provider_fallback(self):
        self.assertIn('"external_video_provider": None', SOURCE)
        self.assertIn("A CUDA GPU is required for Wan 2.2 TI2V-5B", SOURCE)
        self.assertIn("enable_model_cpu_offload", SOURCE)


if __name__ == "__main__":
    unittest.main()
