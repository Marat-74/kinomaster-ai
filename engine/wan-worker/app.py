import asyncio
import base64
import os
import re
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from PIL import Image

MODEL_ID = os.getenv("KINOMASTER_MOTION_MODEL", "Wan-AI/Wan2.2-TI2V-5B-Diffusers")
ENGINE_KEY = os.getenv("KINOMASTER_ENGINE_KEY", "")
DATA_DIR = Path(os.getenv("KINOMASTER_DATA_DIR", "/data"))
OUTPUT_DIR = DATA_DIR / "videos"
INPUT_DIR = DATA_DIR / "inputs"
DB_PATH = DATA_DIR / "jobs.sqlite3"
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 24_000_000
MAX_PROMPT_CHARS = 4000
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
INPUT_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="KinoMaster Local Motion Engine", version="0.2.0")
generation_lock = asyncio.Lock()
_pipeline = None


class MotionJobRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=MAX_PROMPT_CHARS)
    reference_image_data_url: str = Field(min_length=32)
    width: int = Field(default=480, ge=256, le=1280)
    height: int = Field(default=864, ge=256, le=1280)
    num_frames: int = Field(default=121, ge=17, le=121)
    seed: int | None = Field(default=None, ge=0, le=2**31 - 1)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def database():
    connection = sqlite3.connect(DB_PATH, timeout=30)
    connection.row_factory = sqlite3.Row
    try:
        yield connection
        connection.commit()
    finally:
        connection.close()


def initialize_database() -> None:
    with database() as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS motion_jobs (
                id TEXT PRIMARY KEY,
                status TEXT NOT NULL,
                prompt TEXT NOT NULL,
                input_path TEXT NOT NULL,
                width INTEGER NOT NULL,
                height INTEGER NOT NULL,
                num_frames INTEGER NOT NULL,
                seed INTEGER,
                model TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                video_path TEXT,
                size_bytes INTEGER,
                error TEXT
            )
        """)
        # A process killed during inference cannot safely resume the half-written MP4.
        connection.execute("""
            UPDATE motion_jobs
            SET status='failed',
                error='GPU worker restarted during generation; submit the scene again.',
                updated_at=?
            WHERE status='generating'
        """, (now_iso(),))


def require_engine_key(value: str | None) -> None:
    if not ENGINE_KEY:
        raise HTTPException(status_code=503, detail="KINOMASTER_ENGINE_KEY is not configured")
    if not value or value != ENGINE_KEY:
        raise HTTPException(status_code=401, detail="Invalid engine key")


def decode_reference(data_url: str) -> Image.Image:
    match = re.fullmatch(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)", data_url)
    if not match:
        raise HTTPException(status_code=400, detail="Reference must be a PNG, JPEG or WEBP data URL")
    try:
        raw = base64.b64decode(match.group(2), validate=True)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Reference image is not valid base64") from exc
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Reference image exceeds 10 MB")
    try:
        with Image.open(BytesIO(raw)) as probe:
            if probe.width * probe.height > MAX_IMAGE_PIXELS:
                raise HTTPException(status_code=413, detail="Reference image dimensions are too large")
            probe.verify()
        with Image.open(BytesIO(raw)) as source:
            image = source.convert("RGB")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Reference image cannot be decoded") from exc
    return image


def load_pipeline():
    global _pipeline
    if _pipeline is not None:
        return _pipeline

    import torch
    from diffusers import WanImageToVideoPipeline

    if not torch.cuda.is_available():
        raise RuntimeError(
            "A CUDA GPU is required for Wan 2.2 TI2V-5B. "
            "This worker will not silently switch to a paid external video API."
        )

    dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
    _pipeline = WanImageToVideoPipeline.from_pretrained(
        MODEL_ID,
        torch_dtype=dtype,
    )
    # CPU offload keeps the official 5B workflow viable on a single 24 GB GPU.
    _pipeline.enable_model_cpu_offload()
    if hasattr(_pipeline, "vae") and hasattr(_pipeline.vae, "enable_tiling"):
        _pipeline.vae.enable_tiling()
    return _pipeline


def render_video(job: dict[str, Any]) -> tuple[str, int]:
    import torch
    from diffusers.utils import export_to_video

    input_path = Path(job["input_path"])
    with Image.open(input_path) as source:
        image = source.convert("RGB")
    pipe = load_pipeline()
    generator = None
    if job["seed"] is not None:
        generator = torch.Generator(device="cuda").manual_seed(int(job["seed"]))

    # Wan 2.2 TI2V-5B uses WanImageToVideoPipeline for image-conditioned generation.
    result = pipe(
        image=image,
        prompt=job["prompt"],
        negative_prompt=(
            "identity change, different character, extra limbs, "
            "deformed face, flicker, duplicate character, text, watermark"
        ),
        width=int(job["width"]),
        height=int(job["height"]),
        num_frames=int(job["num_frames"]),
        num_inference_steps=30,
        guidance_scale=5.0,
        generator=generator,
    )
    output_path = OUTPUT_DIR / f"{job['id']}.mp4"
    export_to_video(result.frames[0], str(output_path), fps=24)
    if not output_path.is_file() or output_path.stat().st_size == 0:
        raise RuntimeError("The motion model returned no video file")
    return str(output_path), output_path.stat().st_size


async def run_job(job_id: str) -> None:
    async with generation_lock:
        with database() as connection:
            row = connection.execute(
                "SELECT * FROM motion_jobs WHERE id=?", (job_id,)
            ).fetchone()
            if row is None:
                return
            job = dict(row)
            if job["status"] not in ("queued", "generating"):
                return
            connection.execute(
                "UPDATE motion_jobs SET status='generating', updated_at=? WHERE id=?",
                (now_iso(), job_id),
            )

        try:
            video_path, size_bytes = await asyncio.to_thread(render_video, job)
            with database() as connection:
                connection.execute("""
                    UPDATE motion_jobs
                    SET status='ready', video_path=?, size_bytes=?, error=NULL, updated_at=?
                    WHERE id=?
                """, (video_path, size_bytes, now_iso(), job_id))
        except Exception as exc:
            with database() as connection:
                connection.execute("""
                    UPDATE motion_jobs SET status='failed', error=?, updated_at=?
                    WHERE id=?
                """, (str(exc)[:1200], now_iso(), job_id))


@app.on_event("startup")
async def startup() -> None:
    initialize_database()
    with database() as connection:
        pending = connection.execute(
            "SELECT id FROM motion_jobs WHERE status='queued' ORDER BY created_at"
        ).fetchall()
    for row in pending:
        asyncio.create_task(run_job(row["id"]))


@app.get("/health")
async def health():
    with database() as connection:
        counts = {
            row["status"]: row["count"]
            for row in connection.execute(
                "SELECT status, COUNT(*) AS count FROM motion_jobs GROUP BY status"
            ).fetchall()
        }
    return {
        "status": "ok",
        "engine": "kinomaster-local-motion",
        "version": "0.2.0",
        "model": MODEL_ID,
        "model_loaded": _pipeline is not None,
        "gpu_required": True,
        "external_video_provider": None,
        "job_counts": counts,
    }


@app.post("/v1/jobs", status_code=202)
async def create_job(
    request: MotionJobRequest,
    x_kinomaster_engine_key: str | None = Header(default=None),
):
    require_engine_key(x_kinomaster_engine_key)
    if not request.prompt.strip():
        raise HTTPException(status_code=400, detail="Prompt cannot be blank")
    if request.width % 32 or request.height % 32:
        raise HTTPException(status_code=400, detail="Width and height must be multiples of 32")
    if request.num_frames % 4 != 1:
        raise HTTPException(status_code=400, detail="num_frames must be 4n+1 for Wan video latents")

    with database() as connection:
        active_count = connection.execute(
            "SELECT COUNT(*) FROM motion_jobs WHERE status IN ('queued', 'generating')"
        ).fetchone()[0]
    if active_count >= 5:
        raise HTTPException(status_code=429, detail="Motion engine is busy; retry after a current job finishes")

    image = decode_reference(request.reference_image_data_url)
    job_id = str(uuid.uuid4())
    input_path = INPUT_DIR / f"{job_id}.png"
    image.save(input_path, format="PNG")
    now = now_iso()
    try:
        with database() as connection:
            connection.execute("""
                INSERT INTO motion_jobs
                (id, status, prompt, input_path, width, height, num_frames, seed,
                 model, created_at, updated_at)
                VALUES (?, 'queued', ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                job_id, request.prompt.strip(), str(input_path),
                request.width, request.height, request.num_frames, request.seed,
                MODEL_ID, now, now
            ))
    except Exception:
        input_path.unlink(missing_ok=True)
        raise
    asyncio.create_task(run_job(job_id))
    return {
        "ok": True,
        "job_id": job_id,
        "status": "queued",
        "engine": "kinomaster-local-motion",
        "model": MODEL_ID,
    }


@app.get("/v1/jobs/{job_id}")
async def get_job(
    job_id: str,
    x_kinomaster_engine_key: str | None = Header(default=None),
):
    require_engine_key(x_kinomaster_engine_key)
    with database() as connection:
        row = connection.execute(
            "SELECT * FROM motion_jobs WHERE id=?", (job_id,)
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Motion job not found")
    job = dict(row)
    return {
        key: job[key]
        for key in ("id", "status", "model", "created_at", "updated_at", "size_bytes", "error")
    }


@app.get("/v1/jobs/{job_id}/video")
async def get_video(
    job_id: str,
    x_kinomaster_engine_key: str | None = Header(default=None),
):
    require_engine_key(x_kinomaster_engine_key)
    with database() as connection:
        row = connection.execute(
            "SELECT status, video_path FROM motion_jobs WHERE id=?", (job_id,)
        ).fetchone()
    if row is None or row["status"] != "ready":
        raise HTTPException(status_code=409, detail="Motion video is not ready")
    path = Path(row["video_path"])
    if not path.is_file() or path.parent.resolve() != OUTPUT_DIR.resolve():
        raise HTTPException(status_code=404, detail="Motion video file not found")
    return FileResponse(path, media_type="video/mp4", filename=f"kinomaster-{job_id}.mp4")
