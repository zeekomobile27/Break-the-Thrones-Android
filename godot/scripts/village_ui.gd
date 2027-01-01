extends CanvasLayer
class_name ValleyUI

var game: Node
var root: Control
var modal: PanelContainer
var body: VBoxContainer
var hud: Control
var status: Label
var world_title: Label
var world_subtitle: Label
var action: Button
var run_button: Button
var toast: Label
var top_panel: PanelContainer
var _safe_rect := Rect2()
var _layout_timer := 0.0
var language := "ar"
var state := "login"
var email_field: LineEdit
var password_field: LineEdit
var player_field: LineEdit
var family_field: LineEdit
var face: OptionButton
var outfit_choice: OptionButton
var wardrobe_button: Button
var wardrobe_preview: ValleyAvatarVisual
var _wardrobe_current := -1
var _wardrobe_selected := 0
var _wardrobe_apply: Button
var _wardrobe_cancel: Button
var _modal_language: Button
var _wardrobe_choices: Array[Button] = []
var _wardrobe_busy := false
var crest: OptionButton
var status_text := ""
var _toast_serial := 0

func setup(owner_game: Node) -> void:
	game = owner_game
	root = Control.new()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	root.resized.connect(_update_safe_layout)
	root.theme = make_theme()
	var saved = ConfigFile.new()
	if saved.load("user://valley_preferences.cfg") == OK:
		language = str(saved.get_value("interface", "language", "ar"))
	if language not in ["ar", "en"]:
		language = "ar"
	_apply_direction()
	_update_safe_layout()
	show_login()

func t(ar: String, en: String) -> String:
	return ar if language == "ar" else en

func make_theme() -> Theme:
	var theme := Theme.new()
	theme.default_font = load("res://assets/ui/LOTV-UI.ttf")
	theme.default_font_size = 22
	var parchment := Color(0.97, 0.89, 0.71)
	theme.set_color("font_color", "Label", parchment)
	theme.set_color("font_color", "Button", parchment)
	theme.set_color("font_hover_color", "Button", Color(1.0,0.96,0.82))
	theme.set_color("font_pressed_color", "Button", Color(1.0,0.96,0.82))
	theme.set_color("font_color", "LineEdit", parchment)
	theme.set_color("font_placeholder_color", "LineEdit", Color(0.78,0.70,0.55))
	theme.set_color("font_color", "OptionButton", parchment)
	var normal = panel_style(Color(0.23,0.14,0.08,0.98), Color(0.65,0.45,0.20), 6, 1)
	var hover = panel_style(Color(0.38,0.23,0.11,0.98), Color(0.86,0.67,0.32), 6, 2)
	theme.set_stylebox("normal", "Button", normal)
	theme.set_stylebox("hover", "Button", hover)
	theme.set_stylebox("pressed", "Button", hover)
	theme.set_stylebox("disabled", "Button", panel_style(Color(0.16,0.13,0.10,0.72), Color(0.39,0.32,0.22), 6, 1))
	theme.set_stylebox("normal", "LineEdit", panel_style(Color(0.11,0.08,0.06), Color(0.53,0.39,0.22), 5, 1))
	theme.set_stylebox("focus", "LineEdit", hover)
	theme.set_stylebox("normal", "OptionButton", normal)
	theme.set_stylebox("hover", "OptionButton", hover)
	theme.set_stylebox("pressed", "OptionButton", hover)
	theme.set_stylebox("panel", "PopupMenu", panel_style(Color(0.19,0.12,0.08), Color(0.67,0.47,0.25), 5, 1))
	theme.set_color("font_color", "PopupMenu", parchment)
	theme.set_constant("separation", "VBoxContainer", 8)
	return theme

func panel_style(bg: Color, edge: Color, radius: int = 8, width: int = 2) -> StyleBoxFlat:
	var box := StyleBoxFlat.new()
	box.bg_color = bg
	box.border_color = edge
	box.set_border_width_all(width)
	box.set_corner_radius_all(radius)
	box.content_margin_left = 14
	box.content_margin_right = 14
	box.content_margin_top = 8
	box.content_margin_bottom = 8
	return box

func _apply_direction() -> void:
	root.layout_direction = Control.LAYOUT_DIRECTION_RTL if language == "ar" else Control.LAYOUT_DIRECTION_LTR

# Android may reserve a display cutout or inset despite immersive mode. Convert
# physical display coordinates to the logical, expanded portrait viewport.
func _display_safe_rect() -> Rect2:
	var viewport_size := get_viewport().get_visible_rect().size
	var bounds := Rect2(Vector2.ZERO,viewport_size)
	if OS.get_name() != "Android":
		return bounds
	var physical_size := Vector2(DisplayServer.window_get_size())
	if physical_size.x <= 0.0 or physical_size.y <= 0.0:
		return bounds
	var window_origin := Vector2(DisplayServer.window_get_position())
	var safe := Rect2(DisplayServer.get_display_safe_area()).intersection(Rect2(window_origin,physical_size))
	if not safe.has_area():
		return bounds
	var scale := viewport_size / physical_size
	return Rect2((safe.position-window_origin)*scale,safe.size*scale).intersection(bounds)

func _process(delta: float) -> void:
	# Android system/keyboard and gesture insets can change without a viewport resize.
	_layout_timer += delta
	if _layout_timer >= 0.25:
		_layout_timer = 0.0
		var safe := _display_safe_rect()
		if safe != _safe_rect:
			_update_safe_layout()

func _update_safe_layout() -> void:
	if not is_instance_valid(root):
		return
	_safe_rect = _display_safe_rect()
	if is_instance_valid(hud):
		hud.position = _safe_rect.position
		hud.size = _safe_rect.size
	if is_instance_valid(modal):
		var width := minf(620.0,maxf(240.0,_safe_rect.size.x-32.0))
		var height := minf(680.0,maxf(240.0,_safe_rect.size.y-32.0))
		var y := _safe_rect.position.y + (_safe_rect.size.y-height)*0.5
		if state == "wardrobe":
			height = minf(1050.0,maxf(240.0,_safe_rect.size.y-32.0))
			y = _safe_rect.position.y + (_safe_rect.size.y-height)*0.5
		if state == "create":
			height = minf(700.0,_safe_rect.size.y*0.58)
			y = _safe_rect.end.y-height-16.0
		modal.position = Vector2(_safe_rect.position.x+(_safe_rect.size.x-width)*0.5,y)
		modal.size = Vector2(width,height)

func joystick_center() -> Vector2:
	return _safe_rect.position + Vector2(122.0,_safe_rect.size.y-144.0)

func is_joystick_touch(point: Vector2) -> bool:
	return point.distance_to(joystick_center()) <= 108.0

func blocks_world_touch(point: Vector2) -> bool:
	if not _safe_rect.has_point(point):
		return true
	for node in [top_panel,action,run_button]:
		if is_instance_valid(node) and node.is_visible_in_tree() and node.get_global_rect().has_point(point):
			return true
	return false

func toggle_language() -> void:
	if _wardrobe_busy:
		return
	language = "en" if language == "ar" else "ar"
	var saved := ConfigFile.new()
	saved.set_value("interface", "language", language)
	saved.save("user://valley_preferences.cfg")
	_apply_direction()
	match state:
		"login": show_login()
		"verify": show_verification()
		"create": show_creation()
		"world": show_world()
		"wardrobe": show_wardrobe(_wardrobe_current,_wardrobe_selected)
		"reconnect": show_reconnect()
		_: show_login()

func _clear() -> void:
	for child in root.get_children():
		root.remove_child(child)
		child.queue_free()
	wardrobe_preview = null
	wardrobe_button = null
	_wardrobe_apply = null
	_wardrobe_cancel = null
	_modal_language = null
	_wardrobe_choices.clear()
	_wardrobe_busy = false
	modal = null
	hud = null
	top_panel = null
	status = null
	action = null
	run_button = null
	toast = null

func _label(text: String, size: int = 22, align: HorizontalAlignment = HORIZONTAL_ALIGNMENT_CENTER) -> Label:
	var l := Label.new()
	l.text = text
	l.horizontal_alignment = align
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.add_theme_font_size_override("font_size", size)
	return l

func _button(text: String, callback: Callable, icon_name: String = "") -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(0, 47)
	if not icon_name.is_empty():
		b.icon = load("res://assets/ui/icons/" + icon_name + ".svg")
		b.add_theme_constant_override("icon_max_width", 28)
	b.pressed.connect(callback)
	return b

func _field(placeholder: String, secret: bool = false) -> LineEdit:
	var input := LineEdit.new()
	input.placeholder_text = placeholder
	input.secret = secret
	input.custom_minimum_size.y = 47
	input.max_length = 128
	input.clear_button_enabled = not secret
	return input

func _make_modal(title: String, subtitle: String = "") -> void:
	_clear()
	var dim := ColorRect.new()
	dim.color = Color(0.04,0.028,0.016,0.58)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.add_child(dim)
	modal = PanelContainer.new()
	# Keep positioning in physical screen space rather than mirroring it for Arabic.
	modal.layout_direction = Control.LAYOUT_DIRECTION_LTR
	modal.set_anchors_and_offsets_preset(Control.PRESET_TOP_LEFT)
	modal.add_theme_stylebox_override("panel", panel_style(Color(0.12,0.075,0.043,0.97),Color(0.66,0.46,0.20),12,3))
	root.add_child(modal)
	_update_safe_layout()
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	modal.add_child(scroll)
	var margin := MarginContainer.new()
	margin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for side in ["left","right","top","bottom"]:
		margin.add_theme_constant_override("margin_"+side, 14)
	scroll.add_child(margin)
	body = VBoxContainer.new()
	body.layout_direction = Control.LAYOUT_DIRECTION_RTL if language == "ar" else Control.LAYOUT_DIRECTION_LTR
	body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	margin.add_child(body)
	_modal_language = _button(t("English","العربية"), toggle_language,"language")
	_modal_language.custom_minimum_size.y = 38
	body.add_child(_modal_language)
	var ornament := _label("◇ ━━━ ◆ ━━━ ◇",18)
	ornament.modulate = Color(0.85,0.61,0.28)
	body.add_child(ornament)
	body.add_child(_label(title, 33))
	if not subtitle.is_empty():
		body.add_child(_label(subtitle,19))
	status = _label(status_text, 18)
	status.modulate = Color(0.95,0.73,0.42)
	status.custom_minimum_size.y = 28
	body.add_child(status)

func show_login() -> void:
	state = "login"
	_make_modal(t("رايات الممالك: حرب القلاع","Kingdom Banners: Castle War"),t("قريةٌ وعائلةٌ، وحكاية تبدأ من جديد","A village, a family, a new beginning"))
	email_field = _field(t("البريد الإلكتروني","Email"))
	email_field.layout_direction = Control.LAYOUT_DIRECTION_LTR
	email_field.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_EMAIL_ADDRESS
	body.add_child(email_field)
	password_field = _field(t("كلمة المرور","Password"),true)
	body.add_child(password_field)
	body.add_child(_button(t("دخول القرية","Enter the valley"),func(): game.on_login(email_field.text,password_field.text,false),"door"))
	body.add_child(_button(t("إنشاء حساب","Create account"),func(): game.on_login(email_field.text,password_field.text,true)))
	body.add_child(_button(t("استعادة كلمة المرور","Reset password"),func(): game.on_reset(email_field.text)))

func show_verification() -> void:
	state = "verify"
	_make_modal(t("تأكيد بريدك","Verify your email"),t("تحقق من الرسالة المرسلة إلى بريدك ثم تابع.","Confirm your email using the verification message."))
	body.add_child(_button(t("تحققت، تابع","I've verified"),game.on_verify,"door"))
	body.add_child(_button(t("إعادة إرسال رسالة","Resend verification"),game.on_resend))
	body.add_child(_button(t("تسجيل الخروج","Sign out"),game.on_logout,"leave"))

func _choices(labels: Array[String]) -> OptionButton:
	var option := OptionButton.new()
	option.custom_minimum_size.y = 44
	for label in labels:
		option.add_item(label)
	return option

func show_creation() -> void:
	state = "create"
	_make_modal(t("بداية العائلة","Found your family"),t("اختر الاسم والمظهر؛ يحدد السيرفر منزلك في القرية.","Choose a name and appearance; the server assigns your home."))
	player_field = _field(t("اسم الشخصية","Character name"))
	player_field.max_length = 24
	family_field = _field(t("اسم العائلة","Family name"))
	family_field.max_length = 24
	body.add_child(player_field)
	body.add_child(family_field)
	face = _choices([t("وجه · الأول","Face I"),t("وجه · الثاني","Face II"),t("وجه · الثالث","Face III")])
	outfit_choice = _choices(_outfit_names())
	crest = _choices([t("النخلة","Palm"),t("الهلال","Crescent"),t("العين","Spring"),t("الجبل","Mountain")])
	for opt in [face,outfit_choice,crest]:
		body.add_child(opt)
		opt.item_selected.connect(func(_index): game.on_preview(face.selected,outfit_choice.selected,outfit_choice.selected))
	# In portrait the preview occupies the upper half, above a scrollable sheet.
	_update_safe_layout()
	game.on_preview(0,0,0)
	body.add_child(_button(t("تأسيس العائلة","Found family"),func():
		game.on_create(player_field.text,family_field.text,face.selected,outfit_choice.selected,outfit_choice.selected,crest.selected,language),"door"))
	body.add_child(_button(t("خروج","Sign out"),game.on_logout,"leave"))

func show_reconnect() -> void:
	state = "reconnect"
	_make_modal(t("الاتصال بالقرية","Connecting to the valley"),t("انتظر استعادة الجلسة الحية الآمنة؛ لا يمكن اللعب دون اتصال.","Restoring a verified live session. Offline play is disabled."))
	body.add_child(_button(t("إعادة محاولة الاتصال","Retry"),game.on_retry))
	body.add_child(_button(t("تسجيل الخروج","Sign out"),game.on_logout,"leave"))

func show_world() -> void:
	state = "world"
	_clear()
	hud = Control.new()
	# UI text is localized but HUD geometry follows the same physical positions.
	# Inheriting RTL here would place the bottom-right run button under the joystick.
	hud.layout_direction = Control.LAYOUT_DIRECTION_LTR
	hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(hud)
	_update_safe_layout()
	top_panel = PanelContainer.new()
	top_panel.layout_direction = Control.LAYOUT_DIRECTION_LTR
	top_panel.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	top_panel.offset_left = 14
	top_panel.offset_right = -14
	top_panel.offset_top = 10
	top_panel.offset_bottom = 150
	top_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_panel.add_theme_stylebox_override("panel",panel_style(Color(0.11,0.075,0.04,0.89),Color(0.68,0.48,0.22),10,2))
	hud.add_child(top_panel)

	# Two rows leave the scene itself clear, even on narrow portrait screens.
	var column := VBoxContainer.new()
	column.layout_direction = Control.LAYOUT_DIRECTION_RTL if language == "ar" else Control.LAYOUT_DIRECTION_LTR
	column.add_theme_constant_override("separation",5)
	top_panel.add_child(column)
	var labels := VBoxContainer.new()
	labels.add_theme_constant_override("separation",2)
	column.add_child(labels)
	world_title = _label("",24,HORIZONTAL_ALIGNMENT_RIGHT if language == "ar" else HORIZONTAL_ALIGNMENT_LEFT)
	world_subtitle = _label("",17,HORIZONTAL_ALIGNMENT_RIGHT if language == "ar" else HORIZONTAL_ALIGNMENT_LEFT)
	for label in [world_title,world_subtitle]:
		label.autowrap_mode = TextServer.AUTOWRAP_OFF
		label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		labels.add_child(label)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation",5)
	column.add_child(row)
	wardrobe_button = _button(t("ملابس","Clothes"),game.on_open_wardrobe,"wardrobe")
	for button in [_button(t("اللغة","Language"),toggle_language,"language"),_button(t("الكاميرا","Camera"),game.on_center,"compass"),_button(t("الجودة","Quality"),game.on_quality,"sun"),wardrobe_button,_button(t("خروج","Exit"),game.on_logout,"leave")]:
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		button.add_theme_font_size_override("font_size",16)
		button.add_theme_constant_override("icon_max_width",18)
		button.add_theme_constant_override("h_separation",3)
		button.add_theme_stylebox_override("normal",_compact_button_style())
		button.custom_minimum_size = Vector2(0,50)
		row.add_child(button)

	action = _button(t("تفاعل","Interact"),game.on_interact,"door")
	action.layout_direction = Control.LAYOUT_DIRECTION_LTR
	action.add_theme_font_size_override("font_size",20)
	hud.add_child(action)
	action.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
	action.offset_left = -270
	action.offset_right = -24
	action.offset_top = -250
	action.offset_bottom = -183
	action.hide()

	run_button = _button(t("ركض","Run"),func(): pass,"run")
	run_button.layout_direction = Control.LAYOUT_DIRECTION_LTR
	run_button.toggle_mode = true
	hud.add_child(run_button)
	run_button.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
	run_button.offset_left = -146
	run_button.offset_right = -24
	run_button.offset_top = -148
	run_button.offset_bottom = -72

	toast = _label("",20)
	toast.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	toast.offset_left = 26
	toast.offset_right = -26
	toast.offset_top = 166
	toast.offset_bottom = 232
	toast.layout_direction = Control.LAYOUT_DIRECTION_RTL if language == "ar" else Control.LAYOUT_DIRECTION_LTR
	toast.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.add_child(toast)
	game.refresh_hud()

func _compact_button_style() -> StyleBoxFlat:
	var style := panel_style(Color(0.23,0.14,0.08,0.98),Color(0.65,0.45,0.20),6,1)
	style.content_margin_left = 6
	style.content_margin_right = 6
	return style

func _outfit_names() -> Array[String]:
	return [t("تاجر الوادي","Valley merchant"),t("مسافر القافلة","Caravan traveler"),t("حرفي الوادي","Valley artisan")]

func _outfit_detail(index: int) -> String:
	match index:
		0: return t("أزرق نيلي · عمامة عاجية متدلية","Indigo robe · draped ivory turban")
		1: return t("رداء ترابي · وشاح رملي معقود","Earth-tone robe · sand wrap")
		_: return t("كتان زيتوني · غطاء داكن منسدل","Natural olive linen · dark headwrap")

func _outfit_swatch(index: int) -> Color:
	return [Color(0.08,0.29,0.33),Color(0.51,0.25,0.15),Color(0.39,0.40,0.25)][index]

func show_wardrobe(current: int, selected: int = -1) -> void:
	state = "wardrobe"
	_make_modal(t("خزانة الملابس","Wardrobe"),t("اختر طقماً تاريخياً كاملاً؛ يتم حفظه عند التأكيد","Choose a complete historical outfit and apply to save"))
	_wardrobe_current = current
	_wardrobe_selected = selected if selected in range(3) else (current if current in range(3) else 0)
	# The same real production avatar in an isolated 3D viewport, not flat
	# artwork and no changes to the connected character during preview.
	var frame := SubViewportContainer.new()
	frame.custom_minimum_size = Vector2(0,380)
	frame.stretch = true
	frame.mouse_filter = Control.MOUSE_FILTER_IGNORE
	body.add_child(frame)
	var viewport := SubViewport.new()
	viewport.own_world_3d = true
	viewport.transparent_bg = true
	viewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	frame.add_child(viewport)
	wardrobe_preview = game.make_outfit_preview(_wardrobe_selected)
	if is_instance_valid(wardrobe_preview):
		viewport.add_child(wardrobe_preview)
		wardrobe_preview.rotation.y = PI
		wardrobe_preview.set_motion(0.0)
		var view_camera := Camera3D.new()
		view_camera.fov = 38.0
		viewport.add_child(view_camera)
		view_camera.position = Vector3(0,1.2,-3.2)
		view_camera.look_at(Vector3(0,0.9,0))
		view_camera.make_current()
		var key := DirectionalLight3D.new()
		key.rotation_degrees = Vector3(-32.0,145.0,0.0)
		key.light_energy = 1.25
		viewport.add_child(key)
		var ambience := WorldEnvironment.new()
		var environment := Environment.new()
		environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
		environment.ambient_light_color = Color(1.0,0.91,0.77)
		environment.ambient_light_energy = 0.68
		ambience.environment = environment
		viewport.add_child(ambience)
	else:
		body.add_child(_label(t("تعذر عرض الشخصية","Character preview unavailable"),19))
	var names := _outfit_names()
	for i in range(3):
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation",12)
		body.add_child(row)
		var swatch := ColorRect.new()
		swatch.color = _outfit_swatch(i)
		swatch.custom_minimum_size = Vector2(28,28)
		swatch.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		swatch.mouse_filter = Control.MOUSE_FILTER_IGNORE
		row.add_child(swatch)
		var choice := _button(names[i],func(): _select_outfit(i))
		choice.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		choice.toggle_mode = true
		choice.custom_minimum_size.y = 56
		row.add_child(choice)
		_wardrobe_choices.append(choice)
		body.add_child(_label(_outfit_detail(i),17))
	if current < 0:
		body.add_child(_label(t("ملابسك الحالية من الاختيارات القديمة. يمكنك استبدالها بطقم واحد كامل.","Your current clothing uses older separate pieces. You can replace them with one complete outfit."),16))
	var controls := HBoxContainer.new()
	body.add_child(controls)
	_wardrobe_apply = _button(t("اعتماد الطقم","Apply outfit"),func(): game.on_apply_outfit(_wardrobe_selected))
	_wardrobe_cancel = _button(t("رجوع","Cancel"),game.on_close_wardrobe)
	for button in [_wardrobe_apply,_wardrobe_cancel]:
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		button.custom_minimum_size.y = 55
		controls.add_child(button)
	_select_outfit(_wardrobe_selected)

func _select_outfit(index: int) -> void:
	if index not in range(3) or _wardrobe_busy:
		return
	_wardrobe_selected = index
	for i in range(_wardrobe_choices.size()):
		var name := _outfit_names()[i]
		if i == _wardrobe_current:
			name += t(" · الحالي"," · Current")
		_wardrobe_choices[i].text = name
		_wardrobe_choices[i].set_pressed_no_signal(index == i)
	if is_instance_valid(wardrobe_preview):
		game.update_outfit_preview(wardrobe_preview,index)
	if is_instance_valid(_wardrobe_apply):
		_wardrobe_apply.disabled = index == _wardrobe_current or not is_instance_valid(wardrobe_preview)

func wardrobe_saving(saving: bool, error: String = "") -> void:
	if state != "wardrobe":
		return
	_wardrobe_busy = saving
	for button in _wardrobe_choices:
		button.disabled = saving
	if is_instance_valid(_wardrobe_cancel):
		_wardrobe_cancel.disabled = saving
	if is_instance_valid(_modal_language):
		_modal_language.disabled = saving
	if is_instance_valid(_wardrobe_apply):
		_wardrobe_apply.disabled = saving or _wardrobe_selected == _wardrobe_current or not is_instance_valid(wardrobe_preview)
	set_status(t("جاري حفظ الطقم لدى السيرفر…","Saving your outfit on the server…") if saving else error)

func update_hud(village_name: String, family_name: String, count: int) -> void:
	if state != "world":
		return
	world_title.text = village_name
	world_subtitle.text = t("عائلة ","Family ") + family_name + "  •  " + str(count) + "/4 " + t("متصل","online")

func set_action(text: String, visible: bool, merchant: bool = false) -> void:
	if state != "world" or not is_instance_valid(action):
		return
	action.text = text
	action.icon = load("res://assets/ui/icons/" + ("merchant" if merchant else "door") + ".svg")
	action.visible = visible

func sprinting() -> bool:
	return is_instance_valid(run_button) and run_button.button_pressed

func set_status(message: String) -> void:
	status_text = message
	if is_instance_valid(status):
		status.text = message

func notice(message: String) -> void:
	if state != "world" or not is_instance_valid(toast):
		set_status(message)
		return
	_toast_serial += 1
	var serial = _toast_serial
	toast.text = message
	await get_tree().create_timer(4.0).timeout
	if serial == _toast_serial and is_instance_valid(toast):
		toast.text = ""
