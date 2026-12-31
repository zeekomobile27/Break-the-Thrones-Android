extends "res://scripts/strategy/fixed_castle.gd"
## Test-only observation of actual production paint calls and projection.
var capture_trace:=true
var observed_draws:=0
var observed_syncs:=0
var observed_draw_us:Array[int]=[]
var draw_trace:Array=[]
var last_pins:Array[Rect2]=[]

func _sync_estate_camera(blend:float=1.0)->void:
	observed_syncs+=1
	super._sync_estate_camera(blend)

func _draw()->void:
	if capture_trace:draw_trace.clear()
	var start:=Time.get_ticks_usec()
	super._draw()
	var elapsed:=Time.get_ticks_usec()-start
	if capture_trace:last_pins=pins_rendered.duplicate()
	observed_draws+=1
	observed_draw_us.append(elapsed)

func _pin(key:String,caption:String)->void:
	if capture_trace:draw_trace.append(["pin",key,caption])
	super._pin(key,caption)

func _font_line(text:String,at:Vector2,w:float,fs:int,color:Color=LIGHT)->void:
	if capture_trace:draw_trace.append(["font",text,at,w,fs,color])
	super._font_line(text,at,w,fs,color)

func _icon(key:String,rect:Rect2)->void:
	if capture_trace:draw_trace.append(["icon",key,rect])
	super._icon(key,rect)

func _wood(rect:Rect2)->void:
	if capture_trace:draw_trace.append(["wood",rect])
	super._wood(rect)
