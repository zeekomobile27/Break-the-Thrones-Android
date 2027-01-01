extends RefCounted
## Shared window styling, independent of the village renderer and account state.
## Original nine-slice materials. Text and geometry remain native Controls.
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
const GOLD=Color("#e4c390")
const LIGHT=Color("#f5ecd9")
const MUTED=Color("#c6baa7")
const BRONZE=Color("#967a59")
const BACKDROP=preload("res://assets/ui/royal/window-backdrop.svg")
const CARD_FRAME=preload("res://assets/ui/royal/card-frame.svg")
const FRAME=preload("res://assets/ui/royal/window-heading.svg")
const NORMAL=preload("res://assets/ui/royal/control-normal.svg")
const HOVER=preload("res://assets/ui/royal/control-hover.svg")
const PRESSED=preload("res://assets/ui/royal/control-pressed.svg")
const DISABLED=preload("res://assets/ui/royal/control-disabled.svg")
const SELECTED=preload("res://assets/ui/royal/control-selected.svg")
# Reuse immutable resources so repeated receipt redraws do not churn style objects.
static var _skins:Dictionary={}
static var _surface_skins:Dictionary={}
static var _marble:AtlasTexture
const RESOURCE_ATLAS=preload("res://assets/castle/castle-icons.svg")

# The HUD already uses this precise marble glyph. Reuse it in inventory,
# market and production rather than incorrectly showing the stone icon.
static func marble_icon()->Texture2D:
	if _marble==null:
		_marble=AtlasTexture.new()
		_marble.atlas=RESOURCE_ATLAS
		_marble.region=Rect2(3*96,0,96,96)
	return _marble

# Opaque, understated historical detail surface. Cache once per inset and
# keep the original nine-slice royal headers, borders and button artwork.
static func content_surface(margin:=10)->StyleBoxFlat:
	if not _surface_skins.has(margin):
		var item:=frame(Color("#191d1a"),margin,Color("#78664d"))
		item.set_corner_radius_all(8)
		_surface_skins[margin]=item
	return _surface_skins[margin]

static func frame(fill:Color,margin:=12,edge:=BRONZE)->StyleBoxFlat:
	var s:=StyleBoxFlat.new()
	s.bg_color=fill
	s.border_color=edge
	s.set_border_width_all(1)
	s.set_corner_radius_all(5)
	for side in [SIDE_LEFT,SIDE_RIGHT,SIDE_TOP,SIDE_BOTTOM]:
		s.set_content_margin(side,margin)
	return s

static func _texture_style(texture:Texture2D,inset:int,horizontal:int,vertical:int)->StyleBoxTexture:
	var key:=str(texture.get_instance_id())+":"+str(inset)+":"+str(horizontal)+":"+str(vertical)
	if _skins.has(key):return _skins[key]
	var skin:=StyleBoxTexture.new()
	skin.texture=texture
	for side in [SIDE_LEFT,SIDE_RIGHT,SIDE_TOP,SIDE_BOTTOM]:
		skin.set_texture_margin(side,inset)
		skin.set_content_margin(side,horizontal if side in [SIDE_LEFT,SIDE_RIGHT] else vertical)
	_skins[key]=skin
	return skin

static func background(host:Control)->void:
	var image:=TextureRect.new()
	image.texture=BACKDROP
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
	l.add_theme_constant_override("line_spacing",3)
	return l

static func button(value:String,cb:Callable,fs:=21)->Button:
	var b:=Button.new()
	b.text=value
	b.custom_minimum_size=Vector2(0,58)
	b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	b.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	b.add_theme_font_override("font",FONT)
	b.add_theme_font_size_override("font_size",fs)
	apply_button_skin(b,8)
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
	return _texture_style(CARD_FRAME,22,margin,margin)

static func heading_style(margin:=12)->StyleBoxTexture:
	return _texture_style(FRAME,20,margin,margin)

static func button_style(texture:Texture2D,margin:=8)->StyleBoxTexture:
	return _texture_style(texture,14,margin+2,margin)

static func apply_button_skin(b:Button,margin:=7)->void:
	b.add_theme_color_override("font_color",LIGHT)
	b.add_theme_color_override("font_hover_color",Color("#fff4e0"))
	b.add_theme_color_override("font_pressed_color",Color("#fff4e0"))
	b.add_theme_color_override("font_focus_color",Color("#fff4e0"))
	b.add_theme_color_override("font_disabled_color",Color("#b3aea3"))
	b.add_theme_stylebox_override("normal",button_style(NORMAL,margin))
	b.add_theme_stylebox_override("hover",button_style(HOVER,margin))
	b.add_theme_stylebox_override("pressed",button_style(PRESSED,margin))
	b.add_theme_stylebox_override("disabled",button_style(DISABLED,margin))
	# Transparent outline is state-only; does not replace the active skin.
	b.add_theme_stylebox_override("focus",frame(Color.TRANSPARENT,0,GOLD))

static func select_button(b:Button,selected:bool,margin:=8)->void:
	if not selected:return
	b.add_theme_stylebox_override("normal",button_style(SELECTED,margin))
	b.add_theme_stylebox_override("hover",button_style(SELECTED,margin))
	b.add_theme_color_override("font_color",Color("#fff0cc"))

static func apply_scroll_skin(scroll:ScrollContainer)->void:
	var bar:=scroll.get_v_scroll_bar()
	bar.add_theme_stylebox_override("scroll",frame(Color("#151714"),0,Color("#45382b")))
	bar.add_theme_stylebox_override("grabber",frame(Color("#7b6347"),0,Color("#a98d68")))
	bar.add_theme_stylebox_override("grabber_highlight",frame(Color("#907653"),0,Color("#c7ae86")))
	bar.add_theme_stylebox_override("grabber_pressed",frame(Color("#675640"),0,Color("#b99e79")))

static func card(parent:Node)->VBoxContainer:
	var p:=PanelContainer.new()
	p.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	p.add_theme_stylebox_override("panel",panel_style())
	parent.add_child(p)
	var v:=VBoxContainer.new()
	v.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	v.add_theme_constant_override("separation",10)
	p.add_child(v)
	return v

static func caption_plate(parent:Node,value:String,fs:=19)->Label:
	var panel:=PanelContainer.new()
	panel.add_theme_stylebox_override("panel",frame(Color("#161713"),8,Color("#62513e")))
	parent.add_child(panel)
	var text:=label(value,fs,MUTED)
	panel.add_child(text)
	return text

static func title_bar(parent:Node)->HBoxContainer:
	var p:=PanelContainer.new()
	p.add_theme_stylebox_override("panel",heading_style(14))
	parent.add_child(p)
	var h:=HBoxContainer.new()
	h.add_theme_constant_override("separation",10)
	p.add_child(h)
	return h
