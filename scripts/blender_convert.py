"""Convert a glTF with files beside it to GLB in a headless Blender process.
A .blend converts only to a .blend, with nothing but its open scene, whole in one file.

Usage: blender --background --factory-startup --python blender_convert.py -- INPUT OUTPUT
Prints one JSON line prefixed with CATKIT_RESULT so the caller can ignore Blender's log.
"""

import json
import os
import sys
import bpy

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "blender_outside.py"), encoding="utf-8") as stream:
    exec(compile(stream.read(), "blender_outside.py", "exec"))


def restore_skinned_names(source, scene):
    """Skinned meshes with animated expressions come back from a GLB under other names."""
    clips = {}
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "blender_clips.py"),
              encoding="utf-8") as stream:
        exec(compile(stream.read(), "blender_clips.py", "exec"), clips)
    clips["catkit_restore_skinned_names"](source, scene)


def copy_scene(source, output):
    """Write the open scene of a .blend, with what it links and the textures, as one file."""
    bpy.ops.wm.open_mainfile(filepath=source, load_ui=False, use_scripts=False)
    folder = os.path.dirname(os.path.abspath(source))
    catkit_refuse_outside_files(folder)
    outside = catkit_drop_outside_images(folder)
    scene = bpy.context.scene
    if not any(item.type == "MESH" for item in scene.objects):
        raise RuntimeError(f"The open scene, {scene.name}, has no meshes.")
    for block in bpy.data.user_map():
        if block.library:
            block.make_local()
    missing = pack_images(outside)
    catkit_forget_folders(scene)
    bpy.data.libraries.write(output, {scene}, fake_user=True)
    if not os.path.isfile(output):
        raise RuntimeError("Blender could not write the scene.")
    return {"missingTextures": missing}


def pack_images(outside=()):
    """Pack every image in use, returning those Blender can't find rather than losing them silently.

    `outside` names the ones left out because their path leads out of the model's folder."""
    missing = []
    for image in bpy.data.images:
        if image.type != "IMAGE" or not image.users or image.packed_file:
            continue
        if image.source == "GENERATED":
            continue
        if os.path.isfile(bpy.path.abspath(image.filepath)):
            image.pack()
        else:
            name = os.path.basename(image.filepath) or image.name
            missing.append(f"{name} (outside the model's folder)" if name in outside else name)
    return sorted(missing)


def convert(arguments):
    source, output = arguments[:2]
    source_kind = os.path.splitext(source)[1].lower()
    output_kind = os.path.splitext(output)[1].lower()
    if source_kind == ".blend" and output_kind == ".blend":
        return copy_scene(source, output)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    if source_kind in (".glb", ".gltf"):
        # A .gltf finds its .bin and textures beside it by the uris it holds.
        imported = bpy.ops.import_scene.gltf(filepath=source, disable_bone_shape=True)
    else:
        raise RuntimeError(f"Unsupported input format: {source_kind}")
    if "FINISHED" not in imported:
        raise RuntimeError("Blender could not import the model.")
    if not any(item.type == "MESH" for item in scene.objects):
        raise RuntimeError("The model contains no meshes.")
    if source_kind in (".glb", ".gltf"):
        restore_skinned_names(source, scene)

    missing = pack_images()

    if output_kind == ".glb":
        exported = bpy.ops.export_scene.gltf(
            filepath=output, export_format="GLB", use_active_scene=True,
            export_cameras=False, export_lights=False, export_yup=True,
        )
    else:
        raise RuntimeError(f"Unsupported output format: {output_kind}")
    if "FINISHED" not in exported or not os.path.isfile(output):
        raise RuntimeError("Blender could not export the model.")
    return {"missingTextures": missing}


try:
    result = {"ok": True, **convert(sys.argv[sys.argv.index("--") + 1:])}
except Exception as error:  # Report every failure as a readable message.
    result = {"ok": False, "error": str(error)}
print("CATKIT_RESULT " + json.dumps({**result, "blender": bpy.app.version_string}), flush=True)
sys.exit(0 if result["ok"] else 1)
