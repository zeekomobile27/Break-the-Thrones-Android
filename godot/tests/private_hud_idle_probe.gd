extends "res://scripts/strategy/fixed_castle.gd"
## Test-only observation of actual production paint calls and projection.
var capture_trace:=true
var observed_draws:=0
var observed_syncs:=0
var observed_draw_us:Array[int]=[]
var draw_trace:Array=[]
var pin_trace:Array=[]
var static_trace:Array=[]
var last_pins:Array[Rect2]=[]
var collecting_static:=false
var retained_draws:=0
var retained_draw_us:Array[int]=[]

func _sync_estate_camera(blend:float=1.0)->void:
	observed_syncs+=1
	super._sync_estate_camera(blend)

func _draw()->void:
	if capture_trace:pin_trace.clear()
	var start:=Time.get_ticks_usec()
	super._draw()
	var elapsed:=Time.get_ticks_usec()-start
	if capture_trace:
		last_pins=pins_rendered.duplicate()
		_refresh_trace()
	observed_draws+=1
	observed_draw_us.append(elapsed)

func _refresh_trace()->void:
	# The composed draw order stays pins followed by the retained fixed
	# canvas; cached painter commands remain part of render evidence even
	# when that canvas correctly needs no new draw notification.
	draw_trace=pin_trace+static_trace if layout_ready and not story_presentation_mode else []

func _record(event:Array)->void:
	if not capture_trace:return
	if collecting_static:static_trace.append(event)
	else:pin_trace.append(event)

func _pin(key:String,caption:String)->void:
	_record(["pin",key,caption])
	super._pin(key,caption)

func _font_line(text:String,at:Vector2,w:float,fs:int,color:Color=LIGHT)->void:
	_record(["font",text,at,w,fs,color])
	super._font_line(text,at,w,fs,color)

func _icon(key:String,rect:Rect2)->void:
	_record(["icon",key,rect])
	super._icon(key,rect)

func _wood(rect:Rect2)->void:
	_record(["wood",rect])
	super._wood(rect)

func _draw_retained_hud(canvas:CanvasItem)->void:
	var start:=Time.get_ticks_usec()
	if capture_trace:static_trace.clear()
	collecting_static=true
	super._draw_retained_hud(canvas)
	collecting_static=false
	retained_draws+=1
	retained_draw_us.append(Time.get_ticks_usec()-start)
	if capture_trace:_refresh_trace()
