extends RefCounted
## Hero-only current approved art. Other game windows keep their own skin.
const R=preload("res://scripts/strategy/royal_window.gd")
const FRAME=preload("res://assets/ui/showroom/hero-window-reference.png")
const STAGE=preload("res://assets/ui/showroom/hero-stage-frame-reference.png")
const NORMAL=preload("res://assets/ui/showroom/hero-control-reference.png")
const HOVER=preload("res://assets/ui/showroom/hero-control-hover-reference.png")
const PRESSED=preload("res://assets/ui/showroom/hero-control-pressed-reference.png")
const DISABLED=preload("res://assets/ui/showroom/hero-control-disabled-reference.png")
const SELECTED=preload("res://assets/ui/showroom/hero-control-selected-reference.png")
const LEVEL=preload("res://assets/ui/showroom/hero-level-badge.svg")
const LEFT=preload("res://assets/ui/showroom/hero-arrow-left.svg")
const RIGHT=preload("res://assets/ui/showroom/hero-arrow-right.svg")
static var _cache:Dictionary={}

static func _style(tex:Texture2D,margin:int,inset:int)->StyleBoxTexture:
	var key:=str(tex.get_instance_id())+":"+str(margin)+":"+str(inset)
	if _cache.has(key):return _cache[key]
	var style:=StyleBoxTexture.new()
	style.texture=tex
	for side in [SIDE_LEFT,SIDE_RIGHT,SIDE_TOP,SIDE_BOTTOM]:
		style.set_texture_margin(side,inset)
		style.set_content_margin(side,margin)
	_cache[key]=style
	return style

static func panel(margin:=8)->StyleBoxTexture:return _style(FRAME,margin,14)
static func stage_border()->StyleBoxTexture:return _style(STAGE,0,72)
static func apply(b:Button,selected:=false)->void:
	b.add_theme_stylebox_override("normal",_style(SELECTED if selected else NORMAL,7,13))
	b.add_theme_stylebox_override("hover",_style(SELECTED if selected else HOVER,7,13))
	b.add_theme_stylebox_override("pressed",_style(PRESSED,7,13))
	b.add_theme_stylebox_override("disabled",_style(DISABLED,7,13))
	b.add_theme_stylebox_override("focus",R.frame(Color.TRANSPARENT,0,Color("#f3d6a0")))
	b.add_theme_color_override("font_color",Color("#f5dfb4"))
	b.add_theme_color_override("font_hover_color",Color("#fff2ce"))
	b.add_theme_color_override("font_pressed_color",Color("#fff2ce"))
	b.add_theme_color_override("font_disabled_color",Color("#b9a88c"))

static func button(value:String,cb:Callable,fs:=21,selected:=false)->Button:
	var b:=R.button(value,cb,fs)
	apply(b,selected)
	return b
