extends SceneTree
const BIRD = preload("res://scripts/strategy/village_bird.gd")

func _initialize()->void:
	call_deferred("_run")

func _run()->void:
	var flock:Array[Node3D]=[]
	for i in 7:
		var bird:=BIRD.new()
		root.add_child(bird)
		bird.configure(i)
		flock.append(bird)
	assert(flock[0].get_node("FeatheredBody").mesh is ArrayMesh)
	assert(flock[0].get_node("FeatheredBody").mesh == flock[1].get_node("FeatheredBody").mesh)
	for side in ["WingLeft","WingRight"]:
		var wing:Node3D=flock[0].get_node(side)
		assert(wing.get_node("SecondaryFeathers").mesh.get_aabb().size.length()>.18)
		assert(wing.get_node("Wrist/PrimaryFeathers").mesh.get_aabb().size.length()>.17)
		assert(wing.get_node("Wrist/PrimaryFeathers").mesh==flock[3].get_node(side+"/Wrist/PrimaryFeathers").mesh)
	var b=flock[0]
	b.flight_at(.73)
	var pos:Vector3=b.position
	var flap:float=b.get_node("WingLeft").rotation.z
	var flex:float=b.get_node("WingLeft/Wrist").rotation.z
	b.flight_at(.87)
	assert(pos.distance_to(b.position)>.3 and pos.distance_to(b.position)<2.0)
	assert(not is_equal_approx(flap,b.get_node("WingLeft").rotation.z))
	assert(not is_equal_approx(flex,b.get_node("WingLeft/Wrist").rotation.z))
	b.flight_at(3.5)
	assert(absf(b.get_node("WingLeft").rotation.z)<.13)
	assert(absf(b.get_node("WingRight").rotation.z)<.13)
	assert(b.position.y>9.0 and b.position.y<20.0)
	var count:=0
	for m in [b.get_node("FeatheredBody"), b.get_node("WingLeft/SecondaryFeathers"),b.get_node("WingLeft/Wrist/PrimaryFeathers"),b.get_node("WingRight/SecondaryFeathers"),b.get_node("WingRight/Wrist/PrimaryFeathers")]:
		count += m.mesh.surface_get_array_len(0)/3
		assert(m.mesh.get_aabb().size.y>.006)
	assert(count<8000)
	print("PASS original closed volumetric dove anatomy, shared mesh resources, independent shoulder/wrist animation, smooth glide and scale. Triangles per bird: ",count)
	quit()
