import asyncio
import base64
import os
import re
import uuid
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from typing import Any

from fastapi import BackgroundTasks, FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from PIL import Image

MODEL_ID = os.getenv("KINOMASTER_MOTION_MODEL", "Wan-AI/Wan2.2-TI2V-5B-Diffusers")
ENGINE_KEY = os.getenv("KINOMASTER_ENGINE_KEY", "")
OUTPUT_DIR = Path(os.getenv("KINOMASTER_OUTPUT_DIR", "/data/videos"))
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_PROMPT_CHARS = 4000
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="KinoMaster Local Motion Engine", version="0.1.0")
jobs: dict[str, dict[str, Any]] = {}
generation_lock = asyncio.Lock()
_pipeline = None


class MotionJobRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=MAX_PROMPT_CHARS)
    reference_image_data_url: str = Field(min_length=32)
    width: int = Field(default=480, ge=256, le=1280)
    height: int = Field(default=832, ge=256, le=1280)
    num_frames: int = Field(default=81, ge=17, le=121)
    seed: int | None = Field(default=None, ge=0, le=2**31 - 1)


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
        image = Image.open(BytesIO(raw))
        image.verify()
        image = Image.open(BytesIO(raw)).convert("RGB")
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
    _pipeline.enable_model_cpu_offload()
    if hasattr(_pipeline, "vae") and hasattr(_pipeline.vae, "enable_tiling"):
        _pipeline.vae.enable_tiling()
    return _pipeline


def render_video(request: MotionJobRequest, output_path: Path) -> None:
    import torch
    from diffusers.utils import export_to_video

    image = decode_reference(request.reference_image_data_url)
    pipe = load_pipeline()
    generator = None
    if request.seed is not None:
        generator = torch.Generator(device="cuda").manual_seed(request.seed)

    result = pipe(
        image=image,
        prompt=request.prompt,
        negative_prompt=(
            "identity change, different character, extra limbs, "
            "deformed face, flicker, duplicate character, text, watermark"
        ),
        width=request.width,
        height=request.height,
        num_frames=request.num_frames,
        num_inference_steps=30,
        guidance_scale=5.0,
        generator=generator,
    )
    frames = result.frames[0]
    export_to_video(frames, str(output_path), fps=16)


async def run_job(job_id: str, request: MotionJobRequest) -> None:
    async with generation_lock:
        jobs[job_id]["status"] = "generating"
        jobs[job_id]["updated_at"] = datetime.now(timezone.utc).isoformat()
        output_path = OUTPUT_DIR / f"{job_id}.mp4"
        try:
            await asyncio.to_thread(render_video, request, output_path)
            if not output_path.exists() or output_path.stat().st_size == 0:
                raise RuntimeError("The motion model returned no video file")
            jobs[job_id]["status"] = "ready"
            jobs[job_id]["video_path"] = str(output_path)
            jobs[job_id]["size_bytes"] = output_path.stat().st_size
        except Exception as exc:
            jobs[job_id]["status"] = "failed"
            jobs[job_id]["error"] = str(exc)[:1200]
        finally:
            jobs[job_id]["updated_at"] = datetime.now(timezone.utc).isoformat()


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "engine": "kinomaster-local-motion",
        "version": "0.1.0",
        "model": MODEL_ID,
        "model_loaded": _pipeline is not None,
        "gpu_required": True,
        "external_video_provider": None,
    }


@app.post("/v1/jobs", status_code=202)
async def create_job(
    request: MotionJobRequest,
    background_tasks: BackgroundTasks,
    x_kinomaster_engine_key: str | None = Header(default=None),
):
    require_engine_key(x_kinomaster_engine_key)
    if not request.prompt.strip():
        raise HTTPException(status_code=400, detail="Prompt cannot be blank")
    if request.width % 16 or request.height % 16:
        raise HTTPException(status_code=400, detail="Width and height must be multiples of 16")
    # Validate the image before accepting a job, so malformed uploads fail immediately.
    decode_reference(request.reference_image_data_url)
    job_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    jobs[job_id] = {
        "id": job_id,
        "status": "queued",
        "created_at": now,
        "updated_at": now,
        "model": MODEL_ID,
    }
    background_tasks.add_task(run_job, job_id, request)
    return {"ok": True, "job_id": job_id, "status": "queued", "engine": "kinomaster-local-motion"}


@app.get("/v1/jobs/{job_id}")
async def get_job(
    job_id: str,
    x_kinomaster_engine_key: str | None = Header(default=None),
):
    require_engine_key(x_kinomaster_engine_key)
    job = jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Motion job not found")
    return {key: value for key, value in job.items() if key != "video_path"}


@app.get("/v1/jobs/{job_id}/video")
async def get_video(
    job_id: str,
    x_kinomaster_engine_key: str | None = Header(default=None),
):
    require_engine_key(x_kinomaster_engine_key)
    job = jobs.get(job_id)
    if not job or job.get("status") != "ready":
        raise HTTPException(status_code=409, detail="Motion video is not ready")
    path = Path(job["video_path"])
    if not path.is_file() or path.parent.resolve() != OUTPUT_DIR.resolve():
        raise HTTPException(status_code=404, detail="Motion video file not found")
    return FileResponse(path, media_type="video/mp4", filename=f"kinomaster-{job_id}.mp4")
