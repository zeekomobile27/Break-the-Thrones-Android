extends Control
## Context action selector, shared by the village map and private estate.
## All layout/input coordinates are viewport-local. No economy state is held.
signal chosen(action_id:String)
signal dismissed
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const GOLD=Color("#efd18a")
const PALE=Color("#fff1cb")
const ICONS={
	"details":preload("res://assets/castle/icons/missions.png"),
	"upgrade":preload("res://assets/castle/icons/castle.png"),
	"build":preload("res://assets/castle/icons/castle.png"),
	"expand":preload("res://assets/castle/icons/village.png"),
	"farm":preload("res://assets/castle/icons/wheat.png"),
	"mine":preload("res://assets/castle/icons/gold.png"),
	"hire":preload("res://assets/castle/icons/market.png"),
	"workers":preload("res://assets/castle/icons/profile.png"),
	"collect":preload("res://assets/castle/icons/bag.png"),
	"produce":preload("res://assets/castle/icons/wood.png"),
	"wood":preload("res://assets/castle/icons/wood.png"),
	"stone":preload("res://assets/castle/icons/stone.png"),
	"marble":preload("res://assets/castle/icons/stone.png"),
	"gold":preload("res://assets/castle/icons/gold.png"),
	"market":preload("res://assets/castle/icons/market.png"),
	"village":preload("res://assets/castle/icons/village.png"),
	"palace":preload("res://assets/castle/icons/crown.png"),
	"keep":preload("res://assets/castle/icons/castle.png"),
	"castle":preload("res://assets/castle/icons/castle.png"),
	"orchard":preload("res://assets/castle/icons/wheat.png"),
	"gate":preload("res://assets/castle/icons/village.png"),
	"move":preload("res://assets/castle/icons/village.png"),
	"bag":preload("res://assets/castle/icons/bag.png"),
	"close":preload("res://assets/castle/icons/settings.png"),
	"tasks":preload("res://assets/castle/icons/missions.png"),
	"heroes":preload("res://assets/castle/icons/heroes.png"),
	"mail":preload("res://assets/castle/icons/mail.png"),
	"events":preload("res://assets/castle/icons/events.png"),
	"profile":preload("res://assets/castle/icons/profile.png"),
	"settings":preload("res://assets/castle/icons/settings.png"),
}
var _backdrop:ColorRect
var _material:ShaderMaterial
var _actions:Array[Dictionary]=[]
var _cards:Array[Control]=[]
var target_rect:=Rect2()
var safe_rect:=Rect2()
var exclusions:Array[Rect2]=[]
var language:="ar"
var spotlight_center:=Vector2.ZERO
var spotlight_radius:=32.0
var layout_boxes:Array[Rect2]=[]
var arc_direction:=-PI*.5
var _opened:=false
var _touch_index:=-1
var _down_point:=Vector2.ZERO
var _down_action:=-1
var _dragged:=false
var _unit:=1.0

func _ready()->void:
	name="ContextActionArc"
	# Camera projection and spotlight shader use physical left-to-right viewport
	# coordinates, irrespective of the phone's locale. Godot's inherited RTL
	# Control mirroring otherwise moves children outside the screen while the
	# hitboxes remain in the intended positions. Text still follows Unicode bidi.
	layout_direction=Control.LAYOUT_DIRECTION_LTR
	mouse_filter=Control.MOUSE_FILTER_STOP
	focus_mode=Control.FOCUS_NONE
	z_index=200
	_backdrop=ColorRect.new()
	_backdrop.mouse_filter=Control.MOUSE_FILTER_IGNORE
	_backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var shader:=Shader.new()
	shader.code="""
shader_type canvas_item;
render_mode unshaded;
uniform vec2 viewport_size=vec2(720.0,1280.0);
uniform vec2 spotlight_center=vec2(360.0,640.0);
uniform float spotlight_radius=75.0;
uniform float feather=30.0;
void fragment(){
	float d=length(UV*viewport_size-spotlight_center);
	float darkness=0.72*smoothstep(spotlight_radius-feather*0.70,spotlight_radius+feather*1.2,d);
	// Broad and feathered amber halo; no crisp bounding circle or opaque mask.
	float hp=(d-spotlight_radius)/(feather*0.90);
	float halo=exp(-hp*hp)*0.12;
	float alpha=clamp(darkness+halo,0.0,0.80);
	vec3 mixed=mix(vec3(0.018,0.014,0.022),vec3(0.90,0.58,0.20),halo/max(alpha,0.001));
	COLOR=vec4(mixed,alpha);
}
"""
	_material=ShaderMaterial.new()
	_material.shader=shader
	_backdrop.material=_material
	add_child(_backdrop)
	resized.connect(_relayout)
	hide()
	set_process_unhandled_key_input(true)

## Project an actual world-space target AABB to screen pixels. Clip 3D
## edges against the camera's near plane before projecting, preventing an
## enlarged close-up's invisible rear corners from moving the spotlight.
static func project_aabb(camera:Camera3D,bounds:AABB)->Rect2:
	if camera==null:return Rect2()
	var corners:Array[Vector3]=[]
	var depths:Array[float]=[]
	var points:Array[Vector2]=[]
	var near_depth:=maxf(camera.near+.005,.015)
	for i in 8:
		var p:=bounds.position+Vector3(bounds.size.x if i&1 else 0.0,bounds.size.y if i&2 else 0.0,bounds.size.z if i&4 else 0.0)
		corners.append(p)
		var depth:float=-camera.to_local(p).z
		depths.append(depth)
		if depth>=near_depth:points.append(camera.unproject_position(p))
	for i in 8:
		for bit in [1,2,4]:
			var j:int=i^int(bit)
			if i>=j:continue
			var a:float=depths[i]
			var b:float=depths[j]
			if (a<near_depth)!=(b<near_depth):
				var p:Vector3=corners[i].lerp(corners[j],(near_depth-a)/(b-a))
				points.append(camera.unproject_position(p))
	var vp:Rect2=camera.get_viewport().get_visible_rect()
	if points.is_empty():return Rect2()
	var lo:Vector2=points[0]
	var hi:=lo
	for p in points:
		lo=lo.min(p)
		hi=hi.max(p)
	return Rect2(lo,hi-lo).intersection(vp)


func is_open()->bool:
	return _opened

func open(projected:Rect2,available:Rect2,actions:Array,lang:String="ar",obstacles:Array=[])->void:
	if not is_node_ready():
		await ready
	target_rect=projected
	safe_rect=available
	language=lang
	exclusions.assign(obstacles)
	_actions.clear()
	for info in actions:
		if info is Dictionary and not str(info.get("id","")).is_empty():
			_actions.append(info.duplicate())
	if _actions.is_empty():
		close()
		return
	_opened=true
	_touch_index=-1
	_down_action=-1
	_dragged=false
	show()
	_relayout()

func close()->void:
	_opened=false
	hide()
	_touch_index=-1
	_down_action=-1
	_dragged=false

func _dismiss()->void:
	close()
	dismissed.emit()

func _act(index:int)->void:
	if index<0 or index>=_actions.size():return
	if bool(_actions[index].get("disabled",false)):return
	var key:=str(_actions[index].id)
	close()
	chosen.emit(key)

func _unhandled_key_input(event:InputEvent)->void:
	if _opened and event.is_action_pressed("ui_cancel"):
		_dismiss()
		get_viewport().set_input_as_handled()

func _area(r:Rect2)->float:
	return maxf(0,r.size.x)*maxf(0,r.size.y)

func _label(info:Dictionary)->String:
	return str(info.get(language,info.get("en",info.get("ar",info.id))))

func _icon(info:Dictionary)->Texture2D:
	var supplied:Variant=info.get("icon",info.id)
	if supplied is Texture2D:return supplied
	return ICONS.get(str(supplied),ICONS.details)

func _card_size(m:float)->Vector2:
	# Preserve the 68px artwork and the full two-line label height, but
	# remove unnecessary horizontal hitbox padding. This lets visually
	# adjacent icons sit nearer while their finger-sized targets stay apart.
	return Vector2(108.0,120.0)*m

func _layout_candidate(center:Vector2,base:float,radius:float,spread:float,dim:Vector2,count:int)->Array[Rect2]:
	var result:Array[Rect2]=[]
	for i in count:
		var theta:=base
		if count>1:theta+=lerpf(-spread*.5,spread*.5,float(i)/float(count-1))
		var at:=center+Vector2(cos(theta),sin(theta))*radius
		result.append(Rect2(at-dim*.5,dim))
	return result

func _candidate_score(boxes:Array[Rect2],usable:Rect2,dir:float,shift:Vector2,radius:float,m:float,allow_spot:bool)->float:
	# Hard constraints: all labels and icons within usable screen; no overlaps
	# with other action cards or supplied HUD exclusions.
	var expect:=_unit
	for i in boxes.size():
		var r:=boxes[i]
		if not usable.encloses(r):return INF
		for j in i:
			if r.grow(2.5*m).intersects(boxes[j]):return INF
		for obstacle in exclusions:
			if r.grow(1.5*m).intersects(obstacle):return INF
	var score:=absf(wrapf(dir+PI*.5,-PI,PI))*70.0*expect
	score+=shift.length()*.38+radius*.10+(_unit-m)*250.0
	# Keep adjacent cards visually grouped, independently of the selected
	# building's zoom/spotlight radius. Penalize the empty space beyond the
	# actual non-overlap clearance, not the useful rectangular tap targets.
	# With an up-facing pair this gives ~112px centres at normal scale, not
	# hundreds of pixels merely because a large building was tapped.
	if boxes.size()>1:
		var spacing_cost:=0.0
		for i in range(1,boxes.size()):
			var delta:=boxes[i].get_center()-boxes[i-1].get_center()
			var length:=delta.length()
			var axis:=delta.normalized().abs()
			var min_sep:=minf((boxes[i].size.x+2.5*m)/maxf(axis.x,.001),(boxes[i].size.y+2.5*m)/maxf(axis.y,.001))
			spacing_cost+=maxf(0.0,length-min_sep)*1.10+length*.20
		score+=spacing_cost/float(boxes.size()-1)
	for r in boxes:
		var closest:=spotlight_center.clamp(r.position,r.end)
		var dist:=spotlight_center.distance_to(closest)
		# Avoid covering focal object. Very large close-up subjects may
		# need a button over the outer translucent feather ring, never center.
		var required:=spotlight_radius*(.42 if allow_spot else .84)
		if dist<required:return INF
		score+=maxf(0.0,spotlight_radius+7.0*m-dist)*.8
	return score

func _find_layout(usable:Rect2)->Dictionary:
	var count:=_actions.size()
	var best:={"score":INF}
	var inset_center:=spotlight_center.clamp(usable.position+Vector2(10,10),usable.end-Vector2(10,10))
	var to_center:=usable.get_center()-inset_center
	# Upward is tried and preferred. Near edges use a rotated arc, or
	# position it on the inward side; reduce footprint only if necessary.
	var directions:Array[float]=[-PI*.5,-PI*.25,-PI*.75,0,-PI,PI*.25,PI*.75,PI*.5]
	if to_center.length()>1:
		directions.append(to_center.angle())
		directions.append(to_center.angle()+PI*.30)
		directions.append(to_center.angle()-PI*.30)
	for relax in [false,true]:
		for scale_factor in [1.0,.91,.82,.73,.65]:
			var m:=_unit*float(scale_factor)
			var dim:=_card_size(m)
			var spreads:Array[float]=[deg_to_rad(90.0),deg_to_rad(120.0),deg_to_rad(155.0),deg_to_rad(185.0)]
			if count==2:spreads=[deg_to_rad(54.0),deg_to_rad(82.0),deg_to_rad(120.0)]
			elif count==1:spreads=[0.0]
			var base_r:=spotlight_radius+maxf(dim.x,dim.y)*.54
			var max_r:=maxf(base_r,usable.size.length()*.74)
			var radii:Array[float]=[]
			for ratio in [.77,.89,1.0,1.13,1.28,1.46,1.67,2.0,2.35]:
				var value:=base_r*float(ratio)
				if value<=max_r:radii.append(value)
			var shifts:Array[Vector2]=[Vector2.ZERO]
			if to_center.length()>1:
				shifts.append(to_center.normalized()*minf(spotlight_radius*.44,55*m))
				shifts.append(to_center.normalized()*minf(spotlight_radius*.85,105*m))
				shifts.append(to_center.normalized()*minf(spotlight_radius*1.35,160*m))
			for d in directions:
				for rad in radii:
					# Derive a tight spread from the desired centre chord at
					# this radius. The old fixed minimum 54/90 degrees made
					# icons drift apart as the focal building grew on screen.
					# Search small extras for diagonals/edges and keep the old
					# wide candidates as emergency layouts for tight HUD areas.
					var packed_spreads:=spreads.duplicate()
					if count>1:
						for chord in [112.0,122.0,135.0,150.0,166.0]:
							var compact_angle:=2.0*asin(minf(float(chord)*m/(2.0*rad),1.0))*float(count-1)
							if compact_angle<=deg_to_rad(185.0):packed_spreads.append(compact_angle)
					for spread in packed_spreads:
						for sh in shifts:
							var boxes:=_layout_candidate(inset_center+sh,d,rad,spread,dim,count)
							var score:=_candidate_score(boxes,usable,d,sh,rad,m,relax)
							if score<float(best.score):
								best={"score":score,"boxes":boxes,"scale":m,"direction":d}
			if is_finite(float(best.score)):return best
	return _free_arc(usable)

func _free_arc(usable:Rect2)->Dictionary:
	# Extreme screens/large selection: fit a translated shallow upward arc
	# in available screen space. Still a curve, never clipped or overlapping.
	var count:=_actions.size()
	var best:={"score":INF}
	for scale_factor in [.80,.72,.64,.56,.50,.42]:
		var m:=_unit*float(scale_factor)
		var dim:=_card_size(m)
		for aspect in [Vector2(1,0),Vector2(0,1)]:
			var step:float=(dim.x if aspect.x>0 else dim.y)+3*m
			var span:float=(count-1)*step+maxf(dim.x,dim.y)
			for y in [.075,.18,.30,.42,.54,.66,.78,.90]:
				for x in [.10,.24,.38,.50,.62,.76,.9]:
					var center:=usable.position+usable.size*Vector2(x,y)
					var boxes:Array[Rect2]=[]
					for i in count:
						var a:float=float(i)-float(count-1)*.5
						var offset:Vector2=aspect*a*step
						var curve:=18*m*pow(a/maxf(float(count-1)*.5,1),2.0)
						offset+=Vector2(-aspect.y,aspect.x)*curve
						boxes.append(Rect2(center+offset-dim*.5,dim))
					var score:=_candidate_score(boxes,usable,-PI*.5,center-spotlight_center,span,m,true)
					if score<float(best.score):best={"score":score,"boxes":boxes,"scale":m,"direction":-PI*.5}
			if is_finite(float(best.score)):return best
	# This only occurs when a caller supplies no feasible available area (for
	# example all screen space covered by exclusions). Never create hidden
	# active buttons; close rather than selecting an unintended action.
	return best

func _relayout()->void:
	if not _opened or size.x<1 or size.y<1:return
	var bounds:=Rect2(Vector2.ZERO,size)
	var usable:=bounds.intersection(safe_rect).grow(-3.0)
	if usable.size.x<60 or usable.size.y<60:
		_dismiss()
		return
	_unit=clampf(size.x/720.0,.48,1.3)
	var chosen_visible:=target_rect.intersection(bounds)
	if chosen_visible.size.x<1 or chosen_visible.size.y<1:
		chosen_visible=Rect2(target_rect.get_center().clamp(bounds.position,bounds.end)-Vector2.ONE*8,Vector2.ONE*16)
	spotlight_center=chosen_visible.get_center()
	spotlight_radius=clampf(chosen_visible.size.length()*.48,36*_unit,minf(size.x*.33,size.y*.25))
	var data:=_find_layout(usable)
	if not is_finite(float(data.score)):
		_dismiss()
		return
	layout_boxes.assign(data.boxes)
	arc_direction=float(data.direction)
	_backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_material.set_shader_parameter("viewport_size",size)
	_material.set_shader_parameter("spotlight_center",spotlight_center)
	_material.set_shader_parameter("spotlight_radius",spotlight_radius)
	_material.set_shader_parameter("feather",maxf(19*_unit,spotlight_radius*.25))
	for c in _cards:
		remove_child(c)
		c.queue_free()
	_cards.clear()
	for i in _actions.size():
		_create_card(i,float(data.scale))

func _create_card(index:int,m:float)->void:
	var info:=_actions[index]
	var box:=layout_boxes[index]
	var b:=Button.new()
	b.name="ContextAction_"+str(info.id)
	b.mouse_filter=Control.MOUSE_FILTER_IGNORE # single input path handles touch
	b.focus_mode=Control.FOCUS_NONE
	b.disabled=bool(info.get("disabled",false))
	b.accessibility_name=_label(info)
	b.tooltip_text=b.accessibility_name
	b.layout_direction=Control.LAYOUT_DIRECTION_LTR
	b.add_theme_stylebox_override("normal",StyleBoxEmpty.new())
	# Establish the final parent coordinate system before applying geometry.
	add_child(b)
	b.size=box.size
	b.position=box.position
	b.pressed.connect(_act.bind(index))
	var plate:=TextureRect.new()
	plate.texture=_icon(info)
	plate.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	plate.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	plate.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var diameter:=68.0*m
	b.add_child(plate)
	plate.size=Vector2.ONE*diameter
	plate.position=Vector2((box.size.x-diameter)*.5,0)
	var l:=Label.new()
	l.text_direction=Control.TEXT_DIRECTION_AUTO
	l.layout_direction=Control.LAYOUT_DIRECTION_LTR
	l.language=language
	l.mouse_filter=Control.MOUSE_FILTER_IGNORE
	l.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	l.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
	# Explicitly measure at final card width. An autowrapping Label added at
	# zero width can retain an enormous minimum height for a frame; its text
	# then renders far below the icon, outside the tested hit rectangle.
	l.autowrap_mode=TextServer.AUTOWRAP_OFF
	l.add_theme_font_override("font",FONT)
	l.add_theme_constant_override("line_spacing",0)
	var label_size:=Vector2(box.size.x,box.size.y-diameter)
	var fitted:=_fit_label(_label(info),label_size,m)
	l.text=str(fitted.text)
	l.add_theme_font_size_override("font_size",int(fitted.font_size))
	l.add_theme_color_override("font_color",PALE)
	l.add_theme_color_override("font_outline_color",Color("#21130b"))
	l.add_theme_constant_override("outline_size",maxi(1,roundi(4*m)))
	# Give the label valid dimensions before attaching it to avoid deferred
	# minimum-size/reflow from its initial 0×0 rectangle.
	l.size=label_size
	l.position=Vector2(0,diameter)
	b.add_child(l)
	l.size=label_size
	l.position=Vector2(0,diameter)
	if b.disabled:b.modulate=Color(.68,.68,.68,.73)
	_cards.append(b)

func _fit_label(txt:String,dim:Vector2,m:float)->Dictionary:
	var words:=txt.split(" ",false)
	var w:=dim.x-8*m
	var h:=dim.y-3*m
	for fs in range(maxi(5,roundi(20*m)),4,-1):
		var line_height:=FONT.get_height(fs)
		if line_height>h:continue
		if FONT.get_string_size(txt,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x<=w:
			return {"text":txt,"font_size":fs}
		if words.size()<2 or line_height*2>h:continue
		var best_width:=INF
		var best_text:=""
		for cut in range(1,words.size()):
			var first:=" ".join(words.slice(0,cut))
			var second:=" ".join(words.slice(cut))
			var widest:=maxf(FONT.get_string_size(first,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x,FONT.get_string_size(second,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x)
			if widest<=w and widest<best_width:
				best_width=widest
				best_text=first+"\n"+second
		if not best_text.is_empty():return {"text":best_text,"font_size":fs}
	# All production actions use short labels; a tiny extreme fallback still
	# retains the full label rather than changing the selected action.
	return {"text":txt,"font_size":5}

func _index_at(point:Vector2)->int:
	for i in layout_boxes.size():
		if layout_boxes[i].has_point(point):return i
	return -1

func _begin(point:Vector2,index:int)->void:
	_touch_index=index
	_down_point=point
	_down_action=_index_at(point)
	_dragged=false

func _end(point:Vector2,canceled:bool=false)->void:
	var target:=_index_at(point)
	var selected:=_down_action
	var dragged:=_dragged
	_touch_index=-1
	_down_action=-1
	_dragged=false
	if canceled:return
	if dragged or selected<0 or target!=selected:
		_dismiss()
	else:_act(selected)

func _gui_input(event:InputEvent)->void:
	if not _opened:return
	# No emulated mouse duplicate after touchscreen release.
	if event is InputEventScreenTouch:
		if event.pressed:
			if _touch_index==-1:_begin(event.position,event.index)
		elif _touch_index==event.index:_end(event.position,event.is_canceled())
		accept_event()
	elif event is InputEventScreenDrag:
		if event.index==_touch_index and event.position.distance_to(_down_point)>12*_unit:_dragged=true
		accept_event()
	elif event is InputEventMouseButton and event.device!=InputEvent.DEVICE_ID_EMULATION:
		if event.button_index==MOUSE_BUTTON_LEFT:
			if event.pressed:_begin(event.position,-2)
			elif _touch_index==-2:_end(event.position)
		accept_event()
	elif event is InputEventMouseMotion and event.device!=InputEvent.DEVICE_ID_EMULATION:
		if _touch_index==-2 and event.position.distance_to(_down_point)>12*_unit:_dragged=true
		accept_event()
