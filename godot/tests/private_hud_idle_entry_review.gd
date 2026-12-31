extends "res://scripts/strategy/live_entry.gd"
const HUDProbe=preload("res://tests/private_hud_idle_probe.gd")
# Exact production private factory, only substitute a test timing observer.
func _prepare_private()->void:
	if is_instance_valid(private_court):return
	private_layer=CanvasLayer.new()
	private_layer.name="PrivateFixedCastleCanvas"
	private_layer.layer=10
	add_child(private_layer)
	private_court=HUDProbe.new()
	private_layer.add_child(private_court)
	private_court.setup(self)
	private_court.production_requested.connect(production_coordinator.open_site)
	private_court.market_requested.connect(_focus_market)
	private_court.hide()
