# Run headless in a fresh project. Read only self-contained exports.
extends SceneTree


func _init():
	call_deferred("compare")


func inspect(path: String) -> Dictionary:
	var document := FBXDocument.new()
	var state := FBXState.new()
	var code := document.append_from_file(path, state)
	if code != OK:
		return {"error": code}
	var scene := document.generate_scene(state)
	if not scene:
		return {"error": FAILED}
	root.add_child(scene)
	var triangles := 0
	var bones := 0
	var durations := {}
	var bounds := AABB()
	var first := true
	for node in [scene] + scene.find_children("*", "", true, false):
		if node is MeshInstance3D and node.mesh:
			var faces: PackedVector3Array = node.mesh.get_faces()
			triangles += faces.size() / 3
			for point in faces:
				var world: Vector3 = node.global_transform * point
				bounds = AABB(world, Vector3.ZERO) if first else bounds.expand(world)
				first = false
		elif node is Skeleton3D:
			bones += node.get_bone_count()
		elif node is AnimationPlayer:
			for key in node.get_animation_list():
				durations[key] = node.get_animation(key).length
	scene.free()
	return {"triangles": triangles, "bones": bones, "clips": durations,
			"bounds": [bounds.position.x, bounds.position.y, bounds.position.z,
					   bounds.end.x, bounds.end.y, bounds.end.z]}


func compare():
	var args := OS.get_cmdline_user_args()
	var output := FileAccess.open(args[0], FileAccess.WRITE)
	for i in range(1, args.size()):
		var result := inspect(args[i])
		if result.has("error") or result["triangles"] == 0:
			quit(1)
			return
		output.store_line(JSON.stringify(result))
	output.close()
	quit()
