# KinoMaster Local Motion Engine

This is KinoMaster's self-hosted image-to-video worker. It runs the open-weight
Wan 2.2 TI2V-5B Diffusers pipeline; it does not call Agnes or another hosted
video-generation API.

## Hardware

The worker requires an NVIDIA CUDA GPU. The Wan 2.2 TI2V-5B 720p workflow is
memory-intensive; use a GPU with at least 24 GB VRAM as the initial target.
The model is downloaded from Hugging Face on first load, so the machine needs
network access during setup. Inference itself runs on the worker GPU.

A CPU-only Render instance is not a suitable inference host. Do not deploy this
container to the existing CPU-only KinoMaster Worker or Production service.
Use a separate GPU machine/container and keep its engine key private. If the
home computer has no suitable NVIDIA GPU, the worker can run on a rented GPU
machine: that is payment for compute hardware time, not a subscription to a
closed video-generation API. The model weights remain open and self-hosted.

## Start

Set a strong random `KINOMASTER_ENGINE_KEY` and persistent
`KINOMASTER_OUTPUT_DIR`, then build this directory with Docker on a host that
has NVIDIA Container Toolkit installed:

```bash
docker build -t kinomaster-wan-worker .
docker run --gpus all -p 8000:8000 \
  -e KINOMASTER_ENGINE_KEY="replace-with-a-long-random-secret" \
  -v kinomaster-motion-data:/data/videos \
  kinomaster-wan-worker
```

Check `GET /health`. The model is loaded lazily when the first job starts.

## API

All generation endpoints require `X-KinoMaster-Engine-Key`.

- `POST /v1/jobs`: accepts a prompt, reference image data URL, width, height,
  frame count, and optional seed. Returns a queued job ID.
- `GET /v1/jobs/{job_id}`: returns queued/generating/ready/failed state.
- `GET /v1/jobs/{job_id}/video`: streams the completed MP4.

The first version keeps job metadata in process memory; keep one worker instance
running and do not restart it while jobs are active. Video files are stored in
the mounted output directory.

## Current limitations

This is the first inference worker, not yet the complete character-animation
pipeline. It does not yet create 3D character assets, auto-rig characters,
synthesize Russian dialogue, mix sound, or assemble a full episode. Those stages
will be connected through KinoMaster's scene and character contracts after the
GPU worker passes an end-to-end identity-consistency test.

The service intentionally fails when CUDA is unavailable. It never silently
falls back to Agnes or any paid external video API.
