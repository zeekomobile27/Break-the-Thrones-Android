extends CanvasLayer
## One small animated, click-through, local forecast. All actual resource
## balances and building geometry remain the latest authenticated receipt.
const FONT=preload("res://assets/ui/LOTV-UI.ttf")
var panel:PanelContainer
var label:Label
var pulse:Tween
var generation:=0
var mode:=""
func _ready()->void:
	layer=44
	name="PendingEconomyFeedback"
	var holder:=Control.new()
	add_child(holder)
	holder.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	holder.mouse_filter=Control.MOUSE_FILTER_IGNORE
	panel=PanelContainer.new()
	holder.add_child(panel)
	panel.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	panel.offset_left=16;panel.offset_right=-16;panel.offset_top=145;panel.offset_bottom=216
	panel.mouse_filter=Control.MOUSE_FILTER_IGNORE
	var style:=StyleBoxFlat.new()
	style.bg_color=Color("#25180ff2")
	style.border_color=Color("#cba360")
	style.set_border_width_all(2);style.set_corner_radius_all(8);style.set_content_margin_all(7)
	panel.add_theme_stylebox_override("panel",style)
	label=Label.new()
	label.mouse_filter=Control.MOUSE_FILTER_IGNORE
	label.add_theme_font_override("font",FONT)
	label.add_theme_font_size_override("font_size",18)
	label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	label.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
	label.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	panel.add_child(label)
	panel.hide()

func show_state(message:String,state:String)->void:
	if not is_instance_valid(panel):return
	generation+=1
	var token:=generation
	mode=state
	label.text=message
	panel.visible=not message.is_empty()
	if is_instance_valid(pulse):pulse.kill()
	label.modulate=Color.WHITE
	if not panel.visible:return
	# Routine optimism is a short, click-through acknowledgement, not a
	# persistent waiting/pulsing banner. Failures remain visible longer.
	if state=="confirmed":
		panel.hide()
		return
	label.modulate=Color("#f4d58e") if state=="pending" else Color("#f1b18e")
	await get_tree().create_timer(1.35 if state=="pending" else 3.4).timeout
	if generation==token and is_instance_valid(panel):panel.hide()

func clear()->void:
	generation+=1
	mode=""
	if is_instance_valid(pulse):pulse.kill()
	if is_instance_valid(panel):panel.hide()
