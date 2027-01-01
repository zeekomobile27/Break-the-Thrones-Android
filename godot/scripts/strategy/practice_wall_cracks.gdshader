shader_type spatial;
render_mode unshaded,cull_back,blend_mix,depth_draw_never,shadows_disabled;
uniform sampler2D fracture_map : filter_linear_mipmap, repeat_enable;
uniform float crack_progress : hint_range(0.0,1.0) = 0.0;
uniform float scale_m = 2.2;
uniform bool royal = false;
varying vec3 object_point;
varying vec3 object_normal;
void vertex() {
	object_point = VERTEX;
	object_normal = NORMAL;
	VERTEX += NORMAL * 0.0025;
}
void fragment() {
	// Project cracks onto the actual vertical masonry geometry, including
	// plaster relief and recessed doors; never paint the paving or foliage.
	vec3 n = normalize(object_normal);
	if (abs(n.y) > 0.62) { discard; }
	if (royal) {
		if (abs(object_point.x)>10.25 || object_point.z>2.85 || object_point.z< -12.15) { discard; }
	} else {
		if (abs(object_point.x)>2.73 || object_point.z< -.81 || object_point.z>4.06) { discard; }
	}
	vec2 uv = abs(n.x) > abs(n.z) ? object_point.zy : object_point.xy;
	uv = uv / scale_m + vec2(0.17,0.13);
	vec3 f = texture(fracture_map,uv).rgb;
	float grown = smoothstep(f.b - 0.075,f.b + 0.04,crack_progress);
	float shadow = f.g * grown;
	float core = f.r * grown;
	if (shadow < 0.015) { discard; }
	ALBEDO = mix(vec3(0.27,0.16,0.09),vec3(0.043,0.025,0.017),core);
	ALPHA = clamp(0.32 * shadow + 0.69 * core,0.0,0.98);
}
