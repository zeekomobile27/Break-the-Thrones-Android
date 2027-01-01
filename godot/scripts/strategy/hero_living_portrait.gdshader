shader_type canvas_item;
render_mode unshaded;
// Original owner PNG RGBA is sampled unchanged except localized, guarded fabric
// and chest UV shifts. All motion is on the selected 2D presentation only.
uniform int hero_slot = 0;
uniform float motion_time = 0.0;
uniform float image_aspect = 0.667;
float ellipse(vec2 p, vec2 c, vec2 r) {
	return 1.0 - smoothstep(0.44,1.0,length((p-c)/r));
}
float hash(float p) {
	return fract(sin(p*113.57 + 71.93)*43758.5453);
}
float segment_distance(vec2 p,vec2 a,vec2 b) {
	vec2 d=b-a;
	float t=clamp(dot(p-a,d)/max(dot(d,d),0.00001),0.0,1.0);
	return length(p-(a+d*t));
}
vec2 source_uv(vec2 p,float t) {
	float cloth=0.0;
	float chest=0.0;
	vec2 chest_center=vec2(.5,.3);
	float protected_parts=0.0;
	if (hero_slot==0) {
		// Left floating cloak only; hand, face, kneeling leg and flame
		// blade remain in undistorted source coordinates.
		cloth=ellipse(p,vec2(.12,.36),vec2(.124,.32))+ellipse(p,vec2(.21,.14),vec2(.18,.10));
		chest_center=vec2(.50,.37);
		chest=ellipse(p,chest_center,vec2(.105,.105));
		protected_parts=ellipse(p,vec2(.64,.25),vec2(.13,.17))+ellipse(p,vec2(.35,.48),vec2(.12,.15))+ellipse(p,vec2(.40,.54),vec2(.11,.10))+ellipse(p,vec2(.94,.43),vec2(.14,.13));
	} else if (hero_slot==1) {
		cloth=ellipse(p,vec2(.91,.58),vec2(.105,.27))+ellipse(p,vec2(.18,.20),vec2(.10,.17));
		chest_center=vec2(.51,.25);
		chest=ellipse(p,chest_center,vec2(.13,.105));
		protected_parts=ellipse(p,vec2(.51,.13),vec2(.12,.11))+ellipse(p,vec2(.62,.36),vec2(.13,.10))+ellipse(p,vec2(.26,.48),vec2(.10,.10));
	} else if (hero_slot==2) {
		cloth=ellipse(p,vec2(.92,.50),vec2(.105,.22))+ellipse(p,vec2(.94,.67),vec2(.06,.11));
		chest_center=vec2(.48,.28);
		chest=ellipse(p,chest_center,vec2(.135,.115));
		protected_parts=ellipse(p,vec2(.43,.11),vec2(.15,.13))+ellipse(p,vec2(.76,.46),vec2(.11,.13))+ellipse(p,vec2(.13,.51),vec2(.145,.13));
	} else {
		cloth=ellipse(p,vec2(.86,.62),vec2(.145,.31))+ellipse(p,vec2(.67,.145),vec2(.15,.082));
		chest_center=vec2(.37,.31);
		chest=ellipse(p,chest_center,vec2(.125,.108));
		protected_parts=ellipse(p,vec2(.35,.13),vec2(.14,.13))+ellipse(p,vec2(.17,.47),vec2(.13,.12))+ellipse(p,vec2(.58,.43),vec2(.25,.18));
	}
	float safe=(1.0-clamp(protected_parts,0.0,1.0))*(1.0-smoothstep(.88,.96,p.y));
	float edge=clamp(cloth,0.0,1.0)*safe;
	// Slow inhales with softer exhales, anchored lower body. The chest
	// expands around its own centre rather than sliding the whole image.
	float inhale=sin(t*1.66)*.82+sin(t*3.32-.45)*.18;
	float breath=inhale*chest*safe;
	vec2 relative=p-chest_center;
	p -= relative*vec2(.037,.024)*breath;
	p.y -= breath*.0043;
	// Two travelling, out-of-phase cloth waves. Only fabric ends move
	// appreciably; projected fingers, face, boots, shield and blade stay put.
	float wave=sin(t*2.17-p.y*15.5)+.50*sin(t*3.29-p.y*26.0+p.x*5.4);
	p.x -= edge*.0082*wave;
	p.y -= edge*(.0061*sin(t*2.31+p.x*16.0-p.y*6.2)+.0023*sin(t*3.83-p.y*23.0));
	return p;
}
vec4 over(vec4 base,vec3 rgb,float alpha) {
	float a = alpha + base.a*(1.0-alpha);
	return vec4((rgb*alpha + base.rgb*base.a*(1.0-alpha))/max(a,.0001),a);
}
vec4 sword_fx(vec2 p,float t) {
	// Aspect-correct blade-specific coordinates. Point start on blade beyond
	// hand/hilt, end at tip; only this narrow corridor receives live effects.
	vec2 sc=vec2(image_aspect,1.0);
	vec2 a=(hero_slot==0?vec2(.420,.526):vec2(.154,.561))*sc;
	vec2 b=(hero_slot==0?vec2(.982,.646):vec2(.552,.982))*sc;
	vec2 d=b-a;
	float len=length(d);
	vec2 tangent=d/len;
	vec2 n=vec2(-tangent.y,tangent.x);
	vec2 r=p*sc-a;
	float u=dot(r,tangent)/len;
	float v=dot(r,n);
	if(u<.015 || u>1.012 || abs(v)>.080) return vec4(0.0);
	float taper=smoothstep(.015,.095,u)*(1.0-smoothstep(.93,1.01,u));
	if(hero_slot==2){
		// Time-discrete irregular sparks: segmented forks, blue corona, white
		// hot center. Different jagged shape each of 15 strokes/second.
		float tick=floor(t*15.0);
		float x=u*13.0;
		float seg=clamp(floor(x),0.0,12.0);
		float h0=(hash(seg+tick*37.1)-.5)*.044;
		float h1=(hash(seg+1.0+tick*37.1)-.5)*.044;
		float side=.009*sin(u*18.0+t*8.0);
		float stroke=mix(h0,h1,fract(x))+side;
		float gap=abs(v-stroke);
		float fork=abs(v-(stroke+sin(fract(x)*PI)*(.012+.018*hash(seg+tick))));
		float fork_mask=step(.60,hash(seg+tick*17.0));
		float flick=.4+.60*hash(tick+123.7);
		float glow=(1.0-smoothstep(.002,.012,gap))*.42;
		float core=(1.0-smoothstep(.0007,.0030,gap))*.92;
		float fork_a=(1.0-smoothstep(.00055,.0020,fork))*.7*fork_mask;
		float alpha=clamp((glow+core+fork_a)*taper*flick,0.0,.97);
		vec3 rgb=mix(vec3(.028,.28,1.0),vec3(.91,.99,1.0),clamp(core+fork_a*.4,0.0,1.0));
		return vec4(rgb,alpha);
	}
	// Heat hugs the existing painted flame blade, with moving tongues and
	// small molten cores. No full-screen noise, color wash or weapon shift.
	float x=u*18.0;
	float phase=fract(x*.9-t*2.5);
	float crest=.011+.034*pow(max(0.0,sin(x*2.10-t*7.2+.9*sin(x*1.79+t*5.4))),2.0);
	float turbulence=.006*sin(x*4.62-t*13.0)+.004*sin(x*8.9+t*19.0);
	float distance_up=-v;
	float flame_body=smoothstep(-.006,.004,distance_up)*(1.0-smoothstep(crest*.52,crest,distance_up));
	float furrow=.55+.45*pow(max(0.0,sin(x*3.7-t*14.0+distance_up*58.0)),2.0);
	float foot=(1.0-smoothstep(.002,.011,abs(v+turbulence)))*(.35+.65*phase);
	float core=(1.0-smoothstep(.0009,.0048,abs(v+.004*sin(x*2.2-t*11.0))));
	float heat=clamp((flame_body*furrow*.65+foot*.52+core*.68)*taper,0.0,.91);
	vec3 rgb=mix(vec3(1.0,.15,.011),vec3(1.0,.76,.10),clamp(foot+core,0.0,1.0));
	rgb=mix(rgb,vec3(1.0,.96,.69),core*.75);
	return vec4(rgb,heat);
}
void fragment(){
	// Overscan permits wind at the very edge of the original alpha image
	// without cutting the fingertips, blade tip or trailing cape.
	vec2 p=(UV-vec2(.025))/.95;
	vec2 q=source_uv(p,motion_time);
	vec4 original=vec4(0.0);
	if(q.x>=0.0 && q.x<=1.0 && q.y>=0.0 && q.y<=1.0)
		original=texture(TEXTURE,q);
	if(hero_slot==0 || hero_slot==2){
		vec4 fx=sword_fx(p,motion_time);
		if(fx.a>0.0001) original=over(original,fx.rgb,fx.a);
	}
	COLOR=original;
}
