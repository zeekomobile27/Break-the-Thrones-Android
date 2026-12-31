extends RefCounted
## Shared window styling, independent of the village renderer and account state.
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const GOLD=Color("#efcc82")
const LIGHT=Color("#fff0d2")
const MUTED=Color("#cdb997")
const CARD_FRAME=preload("res://assets/ui/royal/card-frame.svg")
const FRAME=preload("res://assets/castle/wood-gold.svg")

static func frame(fill:Color,margin:=12,edge:=Color("#a88043"))->StyleBoxFlat:
	var s:=StyleBoxFlat.new()
	s.bg_color=fill
	s.border_color=edge
	s.set_border_width_all(2)
	s.set_corner_radius_all(9)
	s.content_margin_left=margin
	s.content_margin_right=margin
	s.content_margin_top=margin
	s.content_margin_bottom=margin
	return s

static func background(host:Control)->void:
	var gradient:=Gradient.new()
	gradient.offsets=PackedFloat32Array([0.0,.43,1.0])
	gradient.colors=PackedColorArray([Color("#302017"),Color("#121014"),Color("#111c33")])
	var texture:=GradientTexture2D.new()
	texture.gradient=gradient
	texture.width=8
	texture.height=512
	texture.fill_from=Vector2(.5,0)
	texture.fill_to=Vector2(.5,1)
	var image:=TextureRect.new()
	image.texture=texture
	image.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	image.mouse_filter=Control.MOUSE_FILTER_IGNORE
	host.add_child(image)
	image.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

static func label(value:String,fs:int,color:=LIGHT)->Label:
	var l:=Label.new()
	l.text=value
	l.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	l.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	l.add_theme_font_override("font",FONT)
	l.add_theme_font_size_override("font_size",fs)
	l.add_theme_color_override("font_color",color)
	return l

static func button(value:String,cb:Callable,fs:=21)->Button:
	var b:=Button.new()
	b.text=value
	b.custom_minimum_size=Vector2(0,54)
	b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	b.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	b.add_theme_font_override("font",FONT)
	b.add_theme_font_size_override("font_size",fs)
	b.add_theme_color_override("font_color",LIGHT)
	b.add_theme_color_override("font_disabled_color",MUTED)
	b.add_theme_stylebox_override("normal",frame(Color("#50301a"),8))
	b.add_theme_stylebox_override("hover",frame(Color("#76502a"),8,GOLD))
	b.add_theme_stylebox_override("pressed",frame(Color("#281a12"),8,GOLD))
	b.add_theme_stylebox_override("disabled",frame(Color("#29262a"),8,Color("#6b5b46")))
	b.add_theme_stylebox_override("focus",frame(Color.TRANSPARENT,0,GOLD))
	b.pressed.connect(cb)
	return b

static func icon(texture:Texture2D,height:float)->TextureRect:
	var picture:=TextureRect.new()
	picture.texture=texture
	picture.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	picture.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	picture.custom_minimum_size=Vector2(0,height)
	picture.mouse_filter=Control.MOUSE_FILTER_IGNORE
	return picture

static func panel_style(margin:=16)->StyleBoxTexture:
	var skin:=StyleBoxTexture.new()
	skin.texture=CARD_FRAME
	for side in [SIDE_LEFT,SIDE_RIGHT,SIDE_TOP,SIDE_BOTTOM]:
		skin.set_texture_margin(side,25)
		skin.set_content_margin(side,margin)
	return skin

static func apply_button_skin(b:Button,margin:=7)->void:
	b.add_theme_color_override("font_color",LIGHT)
	b.add_theme_color_override("font_hover_color",Color.WHITE)
	b.add_theme_color_override("font_disabled_color",MUTED)
	b.add_theme_stylebox_override("normal",frame(Color("#50301a"),margin))
	b.add_theme_stylebox_override("hover",frame(Color("#76502a"),margin,GOLD))
	b.add_theme_stylebox_override("pressed",frame(Color("#281a12"),margin,GOLD))
	b.add_theme_stylebox_override("disabled",frame(Color("#29262a"),margin,Color("#6b5b46")))
	b.add_theme_stylebox_override("focus",frame(Color.TRANSPARENT,0,GOLD))

static func card(parent:Node)->VBoxContainer:
	var p:=PanelContainer.new()
	p.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	p.add_theme_stylebox_override("panel",panel_style())
	parent.add_child(p)
	var v:=VBoxContainer.new()
	v.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	v.add_theme_constant_override("separation",8)
	p.add_child(v)
	return v

static func title_bar(parent:Node)->HBoxContainer:
	var p:=PanelContainer.new()
	var skin:=StyleBoxTexture.new()
	skin.texture=FRAME
	skin.content_margin_left=18
	skin.content_margin_right=18
	skin.content_margin_top=10
	skin.content_margin_bottom=10
	p.add_theme_stylebox_override("panel",skin)
	parent.add_child(p)
	var h:=HBoxContainer.new()
	h.add_theme_constant_override("separation",8)
	p.add_child(h)
	return h
