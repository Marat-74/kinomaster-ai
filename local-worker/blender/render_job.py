#!/usr/bin/env python3
"""Local Blender 3D render worker for KinoMaster AI.

Run inside Blender:
  blender --background --python-exit-code 1 --python local-worker/blender/render_job.py -- --job job.json

The worker imports volumetric GLB/glTF character assets and renders a real 3D scene.
It does not call network APIs, download models, generate motion, or synthesize dialogue.
Character animation must already be embedded in the imported GLB for this first slice.
"""
import argparse
import json
import math
import os
import sys
from pathlib import Path
from urllib.parse import unquote, urlparse


def fail(message):
    raise RuntimeError(message)


def local_path(value, field):
    if not isinstance(value, str) or not value.strip():
        fail(f"{field} must be a non-empty local path")
    if value.startswith(("http://", "https://")):
        fail(f"{field}: network URLs are not accepted by the local worker")
    if value.startswith("file://"):
        value = unquote(urlparse(value).path)
    path = Path(value).expanduser().resolve()
    return path


def vector(value, field, default):
    if value is None:
        value = default
    if not isinstance(value, list) or len(value) != 3:
        fail(f"{field} must be a 3-number array")
    result = []
    for item in value:
        if isinstance(item, bool) or not isinstance(item, (int, float)) or not math.isfinite(item):
            fail(f"{field} must contain only finite numbers")
        result.append(float(item))
    return result


def read_job(path):
    with path.open("r", encoding="utf-8") as handle:
        job = json.load(handle)
    if not isinstance(job, dict) or job.get("schemaVersion") != "1.0.0":
        fail('job.schemaVersion must be "1.0.0"')
    scene_data = job.get("scene")
    if not isinstance(scene_data, dict):
        fail("job.scene must be an object")
    characters = scene_data.get("characters")
    if not isinstance(characters, list) or not characters:
        fail("scene.characters must contain at least one 3D character")
    allowed_body_types = {"humanoid", "bird", "quadruped", "aquatic", "serpentine", "insectoid", "fantasy_creature", "object", "custom"}
    for index, character in enumerate(characters):
        if not isinstance(character, dict):
            fail(f"scene.characters[{index}] must be an object")
        if not isinstance(character.get("characterId"), str) or not character["characterId"].strip():
            fail(f"scene.characters[{index}].characterId is required")
        if character.get("bodyType") not in allowed_body_types:
            fail(f"scene.characters[{index}].bodyType must be a supported 3D body family")
        asset = local_path(character.get("assetPath"), f"scene.characters[{index}].assetPath")
        if asset.suffix.lower() not in (".glb", ".gltf"):
            fail(f"scene.characters[{index}] must be a GLB or glTF 3D asset")
        if not asset.is_file():
            fail(f"3D character asset does not exist: {asset}")
        character["_resolvedAssetPath"] = str(asset)
        character["_location"] = vector(character.get("location"), "character.location", [0, 0, 0])
        character["_rotationEuler"] = vector(character.get("rotationEuler"), "character.rotationEuler", [0, 0, 0])
        scale = character.get("scale", 1.0)
        if isinstance(scale, bool) or not isinstance(scale, (int, float)) or not math.isfinite(scale) or scale <= 0:
            fail("character.scale must be a finite positive number")
        character["_scale"] = float(scale)
    output = job.get("output")
    if not isinstance(output, dict):
        fail("job.output must be an object")
    output_path = local_path(output.get("filePath"), "output.filePath")
    if output_path.exists():
        fail(f"refusing to overwrite existing output: {output_path}")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fmt = output.get("format", "mp4")
    if fmt not in ("mp4", "webm", "png_sequence"):
        fail("output.format must be mp4, webm or png_sequence")
    width = output.get("width", 1080)
    height = output.get("height", 1920)
    fps = output.get("fps", 24)
    frame_start = output.get("frameStart", 1)
    frame_end = output.get("frameEnd", 120)
    for name, value in (("width", width), ("height", height), ("fps", fps), ("frameStart", frame_start), ("frameEnd", frame_end)):
        if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
            fail(f"output.{name} must be a positive integer")
    if frame_end < frame_start:
        fail("output.frameEnd must be >= output.frameStart")
    output["_resolvedPath"] = str(output_path)
    output["_format"] = fmt
    output["_width"] = width
    output["_height"] = height
    output["_fps"] = fps
    output["_frameStart"] = frame_start
    output["_frameEnd"] = frame_end
    return job


def clear_startup_scene(bpy):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.cameras, bpy.data.lights, bpy.data.armatures):
        for datablock in list(datablocks):
            if datablock.users == 0:
                datablocks.remove(datablock)


def import_character(bpy, scene, character):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=character["_resolvedAssetPath"])
    imported = set(bpy.data.objects) - before
    if not imported:
        fail(f"Blender imported no objects from {character['_resolvedAssetPath']}")
    mesh_objects = [obj for obj in imported if obj.type == "MESH"]
    if not mesh_objects:
        fail(f"3D character asset contains no mesh geometry: {character['_resolvedAssetPath']}")
    from mathutils import Vector
    corners = [obj.matrix_world @ Vector(corner) for obj in mesh_objects for corner in obj.bound_box]
    extents = [max(point[axis] for point in corners) - min(point[axis] for point in corners) for axis in range(3)]
    if any(extent <= 0.001 for extent in extents):
        fail(f"character asset appears flat or degenerate; expected volumetric 3D geometry, measured extents={extents}")
    root = bpy.data.objects.new(character.get("name", "KinoCharacterRoot"), None)
    scene.collection.objects.link(root)
    for obj in imported:
        world_matrix = obj.matrix_world.copy()
        obj.parent = root
        obj.matrix_world = world_matrix
    root.location = character["_location"]
    root.rotation_euler = character["_rotationEuler"]
    root.scale = (character["_scale"],) * 3
    return root


def add_environment(bpy, scene, environment):
    if not isinstance(environment, dict):
        environment = {}
    if environment.get("ground", True):
        bpy.ops.mesh.primitive_plane_add(size=float(environment.get("groundSize", 200)), location=(0, 0, 0))
        ground = bpy.context.object
        ground.name = "KinoMaster_Ground"
        material = bpy.data.materials.new("KinoMaster_Ground_Material")
        material.diffuse_color = (0.18, 0.22, 0.16, 1)
        material.use_nodes = True
        bsdf = material.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = material.diffuse_color
            bsdf.inputs["Roughness"].default_value = 0.92
        ground.data.materials.append(material)
    world = bpy.data.worlds.new("KinoMaster_World") if not bpy.data.worlds else bpy.data.worlds[0]
    scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background")
    if background:
        color = environment.get("backgroundColor", [0.05, 0.05, 0.07])
        if not isinstance(color, list) or len(color) != 3:
            fail("environment.backgroundColor must contain three numbers")
        background.inputs["Color"].default_value = (float(color[0]), float(color[1]), float(color[2]), 1)
        background.inputs["Strength"].default_value = float(environment.get("worldStrength", 0.35))


def add_camera_and_lighting(bpy, scene, camera_config):
    if not isinstance(camera_config, dict):
        camera_config = {}
    target = vector(camera_config.get("target"), "camera.target", [0, 0, 1.2])
    location = vector(camera_config.get("location"), "camera.location", [0, -9, 4.2])
    camera_data = bpy.data.cameras.new("KinoMaster_Camera")
    camera = bpy.data.objects.new("KinoMaster_Camera", camera_data)
    scene.collection.objects.link(camera)
    camera.location = location
    direction = (target[0] - location[0], target[1] - location[1], target[2] - location[2])
    from mathutils import Vector
    camera.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()
    camera_data.lens = float(camera_config.get("lens", 42))
    scene.camera = camera

    light_data = bpy.data.lights.new("KinoMaster_Key", type="AREA")
    light = bpy.data.objects.new("KinoMaster_Key", light_data)
    scene.collection.objects.link(light)
    light.location = (4, -4, 7)
    light_data.energy = 1500
    light_data.shape = "DISK"
    light_data.size = 5
    light.rotation_euler = (math.radians(25), 0, math.radians(35))

    fill_data = bpy.data.lights.new("KinoMaster_Fill", type="AREA")
    fill = bpy.data.objects.new("KinoMaster_Fill", fill_data)
    scene.collection.objects.link(fill)
    fill.location = (-4, -1, 4)
    fill_data.energy = 650
    fill_data.size = 4
    fill.rotation_euler = (math.radians(20), 0, math.radians(-45))


def configure_render(scene, output):
    scene.render.resolution_x = output["_width"]
    scene.render.resolution_y = output["_height"]
    scene.render.resolution_percentage = 100
    scene.render.fps = output["_fps"]
    scene.frame_start = output["_frameStart"]
    scene.frame_end = output["_frameEnd"]
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = False
    scene.render.filepath = output["_resolvedPath"]
    if output["_format"] == "png_sequence":
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = str(Path(output["_resolvedPath"]).with_suffix("")) + "_"
    else:
        scene.render.image_settings.file_format = "FFMPEG"
        if output["_format"] == "mp4":
            scene.render.ffmpeg.format = "MPEG4"
            scene.render.ffmpeg.codec = "H264"
        else:
            scene.render.ffmpeg.format = "WEBM"
            scene.render.ffmpeg.codec = "VP9"
    if hasattr(scene, "render") and hasattr(scene.render, "engine"):
        try:
            scene.render.engine = "BLENDER_EEVEE_NEXT"
        except Exception:
            scene.render.engine = "BLENDER_EEVEE"


def main():
    parser = argparse.ArgumentParser(description="KinoMaster local Blender 3D render worker")
    parser.add_argument("--job", required=True, help="Path to a local KinoMaster render job JSON")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else None)

    import bpy
    job_path = local_path(args.job, "--job")
    if not job_path.is_file():
        fail(f"job file does not exist: {job_path}")
    job = read_job(job_path)
    scene_data = job["scene"]
    output = job["output"]

    clear_startup_scene(bpy)
    scene = bpy.context.scene
    for character in scene_data["characters"]:
        import_character(bpy, scene, character)
    add_environment(bpy, scene, scene_data.get("environment", {}))
    add_camera_and_lighting(bpy, scene, scene_data.get("camera", {}))
    configure_render(scene, output)

    if output["_frameStart"] == output["_frameEnd"]:
        scene.frame_set(output["_frameStart"])
        bpy.ops.render.render(write_still=True)
    else:
        bpy.ops.render.render(animation=True)
    print(json.dumps({
        "status": "completed",
        "renderer": "blender",
        "execution": "local",
        "output": output["_resolvedPath"],
        "frames": [output["_frameStart"], output["_frameEnd"]],
        "characters": len(scene_data["characters"])
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
