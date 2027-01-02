shader_type canvas_item;
render_mode unshaded;
// Original owner PNG RGBA is sampled unchanged except localized, guarded fabric
// and chest UV shifts. All motion is on the selected 2D presentation only.
uniform int hero_slot = 0;
uniform float motion_time = 0.0;
uniform float image_aspect = 0.667;
// Exact PNG-specific authored weight field; RGB = free cloak, secondary cloth
// and hair, ribcage. No sample moves hands, face, boots, bow or arrow.
// Masks are data (not color-corrected) and stay on the transparent margin
// as the silhouette ripples. One bilinear fetch replaces dozens of ellipses.
uniform sampler2D motion_mask : filter_linear, repeat_disable;
float hash(float p) {
	return fract(sin(p*113.57 + 71.93)*43758.5453);
}
vec2 source_uv(vec2 p,float t) {
	vec3 weight=texture(motion_mask,clamp(p,vec2(0.0),vec2(1.0))).rgb;
	float cape=weight.r;
	float secondary=weight.g;
	float chest=weight.b;
	vec2 chest_center=vec2(.50,.466);
	if(hero_slot==1) chest_center=vec2(.379,.36);
	else if(hero_slot==2) chest_center=vec2(.40,.37);
	else if(hero_slot==3) chest_center=vec2(.34,.345);
	// The body is planted: breath is a shallow expansion of the ribcage
	// with a slow inhalation and release. The neck, fingers and feet stay fixed.
	float breathe=sin(t*1.47)+.14*sin(t*2.94-.7);
	p -= (p-chest_center)*vec2(.060,.028)*chest*breathe;
	p.y -= chest*breathe*.0048;
	// Soft changes in wind strength; waves travel outwards from the pinned
	// seam. The main fold bends and settles, loose tips lag behind it.
	// Avoid rapid reversals, elastic horizontal noise or whole-portrait bobbing.
	float outward=hero_slot==0 ? -1.0 : 1.0;
	float reach=hero_slot==0 ? 1.0-p.x : p.x;
	float gust=.68+.20*sin(t*.67+.9)+.11*sin(t*.39+2.1);
	float fold=sin(t*1.78 - reach*5.7 - p.y*4.8);
	float tip=sin(t*3.10 - reach*8.9 - p.y*7.8 + .65);
	p.x -= outward*cape*gust*(.0155*fold+.0050*tip);
	p.y -= cape*gust*(.0095*sin(t*1.78 - reach*6.8 - p.y*5.2+.8)+.0031*tip);
	// Different phase and propagation for the lighter scarf and hair. Selective
	// masks make them continue to move after a heavier cloak begins settling.
	float light=sin(t*2.37 - reach*8.0 - p.y*7.0 + 1.3);
	float light_tip=sin(t*4.0 - reach*13.4 - p.y*10.2);
	p.x -= secondary*gust*(.014*light+.0038*light_tip);
	p.y -= secondary*gust*(.009*light+.0031*light_tip);
	return p;
}
vec4 over(vec4 base,vec3 rgb,float alpha) {
	float a = alpha + base.a*(1.0-alpha);
	return vec4((rgb*alpha + base.rgb*base.a*(1.0-alpha))/max(a,.0001),a);
}
vec4 arrow_fx(vec2 p,float t) {
	// Aspect-correct shaft coordinates. Start beyond drawing hand and end at
	// arrowhead; only this narrow corridor receives live electricity.
	vec2 sc=vec2(image_aspect,1.0);
	vec2 a=vec2(.421,.253)*sc;
	vec2 b=vec2(.988,.253)*sc;
	vec2 d=b-a;
	float len=length(d);
	vec2 tangent=d/len;
	vec2 n=vec2(-tangent.y,tangent.x);
	vec2 r=p*sc-a;
	float u=dot(r,tangent)/len;
	float v=dot(r,n);
	if(u<.015 || u>1.012 || abs(v)>.032) return vec4(0.0);
	float taper=smoothstep(.015,.095,u)*(1.0-smoothstep(.93,1.01,u));
	// Time-discrete irregular sparks: segmented forks, blue corona, white
	// hot center. Different jagged shape each of 15 strokes/second.
	float tick=floor(t*15.0);
	float x=u*13.0;
	float seg=clamp(floor(x),0.0,12.0);
	float h0=(hash(seg+tick*37.1)-.5)*.021;
	float h1=(hash(seg+1.0+tick*37.1)-.5)*.021;
	float side=.005*sin(u*18.0+t*8.0);
	float stroke=mix(h0,h1,fract(x))+side;
	float gap=abs(v-stroke);
	float fork=abs(v-(stroke+sin(fract(x)*PI)*(.007+.008*hash(seg+tick))));
	float fork_mask=step(.60,hash(seg+tick*17.0));
	float flick=.4+.60*hash(tick+123.7);
	float glow=(1.0-smoothstep(.002,.012,gap))*.42;
	float core=(1.0-smoothstep(.0007,.0030,gap))*.92;
	float fork_a=(1.0-smoothstep(.00055,.0020,fork))*.7*fork_mask;
	float alpha=clamp((glow+core+fork_a)*taper*flick,0.0,.97);
	vec3 rgb=mix(vec3(.028,.28,1.0),vec3(.91,.99,1.0),clamp(core+fork_a*.4,0.0,1.0));
	return vec4(rgb,alpha);
}

void fragment(){
	// Overscan permits wind at the very edge of the original alpha image
	// without cutting the fingertips, arrowhead or trailing cape.
	vec2 p=(UV-vec2(.025))/.95;
	vec2 q=source_uv(p,motion_time);
	vec4 original=vec4(0.0);
	if(q.x>=0.0 && q.x<=1.0 && q.y>=0.0 && q.y<=1.0)
		original=texture(TEXTURE,q);
	if(hero_slot==2){
		vec4 fx=arrow_fx(p,motion_time);
		if(fx.a>0.0001) original=over(original,fx.rgb,fx.a);
	}
	COLOR=original;
}
