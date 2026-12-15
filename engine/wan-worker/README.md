# KinoMaster Local Motion Engine

This is KinoMaster's self-hosted image-to-video worker. It runs the open-weight
Wan 2.2 TI2V-5B Diffusers pipeline locally on a GPU. It does not call Agnes or
another hosted video-generation API.

## Model and license

- Model: `Wan-AI/Wan2.2-TI2V-5B-Diffusers`
- Runtime pipeline: `WanImageToVideoPipeline`
- Model license: Apache-2.0
- Task: text + reference image to video (image-to-video)
- The reference image is passed as `image=...`; without it, Wan runs text-to-video.

The Diffusers maintainer clarified that the 5B model's image-conditioned path
uses `WanImageToVideoPipeline`, not the text-only `WanPipeline` example shown
in the model card. This worker uses the image-to-video class and passes the
character keyframe as `image=...`. The required Diffusers features are on the
main branch, so this worker installs Diffusers from its official Git repository.

## Hardware

The official Wan 2.2 TI2V-5B recipe lists a single NVIDIA GPU with at least
24 GB VRAM (for example, RTX 4090) for its 720p inference path. This worker
starts with a smaller 480x864 portrait frame target and CPU offload, but actual memory
and speed must be verified on the selected GPU. No CPU-only Render instance
can run this model at useful speed.

Use a separate GPU machine/container and keep its engine key private. If the
home computer has no suitable NVIDIA GPU, the worker can run on a rented GPU
machine: that is payment for compute hardware time, not a subscription to a
closed video-generation API. The model weights remain open and self-hosted.

## Start

Set a strong random `KINOMASTER_ENGINE_KEY` and mount persistent storage at
`/data`. Build this directory on a host with NVIDIA Container Toolkit:

```bash
docker build -t kinomaster-wan-worker .
docker run --gpus all -p 8000:8000 \
  -e KINOMASTER_ENGINE_KEY="replace-with-a-long-random-secret" \
  -v kinomaster-motion-data:/data \
  kinomaster-wan-worker
```

Check `GET /health`. The model is loaded lazily when the first job starts and
cached under `/data/huggingface`.

## API

All generation endpoints require `X-KinoMaster-Engine-Key`.

- `POST /v1/jobs`: accepts prompt, reference image data URL, dimensions,
  frame count, and optional seed. Returns a queued job ID.
- `GET /v1/jobs/{job_id}`: returns queued/generating/ready/failed state.
- `GET /v1/jobs/{job_id}/video`: streams the completed MP4.

Job metadata is stored in SQLite and reference images/videos on persistent
storage. Queued jobs resume after a process restart. A job interrupted while
generating is marked failed rather than exposing a corrupt partial MP4. Only
one GPU generation runs at a time.

## Current limitations

This is the first inference worker, not yet the complete character-animation
pipeline. It does not yet create 3D character assets, auto-rig characters,
synthesize Russian dialogue, mix sound, or assemble a full episode. Wan can
change character details between frames; identity consistency must be tested
on Petrovich and Kuzma before this model is approved for production.

The service intentionally fails when CUDA is unavailable. It never silently
falls back to Agnes or any paid external video API.
