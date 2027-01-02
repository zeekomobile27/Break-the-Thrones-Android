extends SceneTree
## Invoked once by CI after the final asset import. Its output is included
## in both signed packages; no account/session data and no mobile readbacks.
const CACHE=preload("res://scripts/strategy/mobile_render_cache.gd")
const BATCHES=preload("res://scripts/strategy/private_resident_batches.gd")
const TRIAL_ACTOR=preload("res://scripts/strategy/hero_trial_actor.gd")
const AVATAR=preload("res://scripts/avatar_visual.gd")
const WORLD=["referencecastlewalls","referencemountedcastlewalls","referencehome1","referenceprivatekeep1","referenceprivatekeep2","referenceprivatekeep5","planter_pot_clay","palma","palmalod","reference_tree","reference_tree_far","reference_tree_overview"]
func _initialize()->void:
	call_deferred("_run")

func _run()->void:
	var started:=Time.get_ticks_usec()
	var cache:=CACHE.new()
	for name in WORLD:
		var path:String="res://art/world/"+name+".glb"
		var packed:=load(path) as PackedScene
		assert(packed!=null)
		var instance:=packed.instantiate()
		root.add_child(instance)
		for source in instance.find_children("*","MeshInstance3D",true,false):
			var mesh:Mesh=source.mesh
			var key:=CACHE.key(mesh)
			assert(not key.is_empty())
			cache.mesh_lods[key]=CACHE.describe_for_build(mesh)
		instance.free()
	var terrain:Node3D=(load("res://art/world/referenceterrain.glb") as PackedScene).instantiate()
	root.add_child(terrain)
	for source in terrain.find_children("*","MeshInstance3D",true,false):
		for i in source.mesh.get_surface_count():
			var vertices:PackedVector3Array=source.mesh.surface_get_arrays(i)[Mesh.ARRAY_VERTEX]
			for local in vertices:
				var p:Vector3=source.global_transform*local
				if absf(p.x)>345.0 or absf(p.z)>345.0:continue
				var cell:=Vector2i(floori(p.x/8.0),floori(p.z/8.0))
				cache.terrain_heights[cell]=maxf(float(cache.terrain_heights.get(cell,-.035)),p.y)
	terrain.free()
	var wardrobe:=BATCHES.new()
	for i in 3:
		var actor:Node3D=AVATAR.new()
		actor.model_path="res://art/character/reference_resident.glb"
		assert(actor.load_character({"face":"face%02d"%(i+1),"clothing":"robe%02d"%(i+1)}))
		root.add_child(actor)
		actor.enable_ambient_culling()
		wardrobe.install(actor)
		assert(actor.has_meta("private_wardrobe_batch"))
		assert(actor.get_meta("private_wardrobe_batch")==Vector3i(33,13,28))
		actor.free()
	cache.wardrobe_meshes=wardrobe.meshes
	assert(cache.mesh_lods.size()>=15 and cache.terrain_heights.size()>100 and cache.wardrobe_meshes.size()>=18)
	assert(ResourceSaver.save(cache,CACHE.PATH)==OK)
	print("PASS MOBILE_RENDER_CACHE meshes=",cache.mesh_lods.size()," exact terrain cells=",cache.terrain_heights.size()," merged skinned meshes=",cache.wardrobe_meshes.size()," build_ms=",float(Time.get_ticks_usec()-started)/1000.0)
	# The player never needs to synthesize the five skeletal clips for
	# each hero after tapping an attack. Bake the exact two approved
	# local visual practice variants on the build runner instead.
	var clip_ms:=Time.get_ticks_usec()
	var total_bytes:=0
	for roof in 2:
		for slot in 4:
			var hero:=TRIAL_ACTOR.new()
			root.add_child(hero)
			assert(hero.configure(slot,true,false,true,roof==1,true))
			var lib:AnimationLibrary=hero.animation_player.get_animation_library("trial")
			var path:String=TRIAL_ACTOR.PRACTICE_CLIPS[roof][slot]
			assert(ResourceSaver.save(lib,path,ResourceSaver.FLAG_COMPRESS)==OK)
			var file:=FileAccess.open(path,FileAccess.READ)
			assert(file!=null and file.get_length()>0)
			total_bytes+=file.get_length()
			file.close()
			var reloaded:=ResourceLoader.load(path,"AnimationLibrary",ResourceLoader.CACHE_MODE_IGNORE) as AnimationLibrary
			assert(reloaded!=null and reloaded.get_animation_list()==lib.get_animation_list())
			hero.free()
	print("PASS BUILD_TRIAL_CLIPS eight exact animation libraries bytes=",total_bytes," build_ms=",float(Time.get_ticks_usec()-clip_ms)/1000.0)
	quit(0)
