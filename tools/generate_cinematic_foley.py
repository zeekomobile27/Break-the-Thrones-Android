#!/usr/bin/env python3
"""Original procedural nonmusical effects for The Last Heir. No samples, models, speech or music."""
from pathlib import Path
import subprocess, tempfile, wave
import numpy as np
from scipy import signal

RATE=32000
rng=np.random.default_rng(20270102)
DEST=Path(__file__).resolve().parents[1]/"godot/assets/cinematic/audio"
DEST.mkdir(parents=True, exist_ok=True)

def nsec(seconds):
    return int(round(seconds*RATE))
def tsec(seconds):
    return np.arange(nsec(seconds),dtype=np.float64)/RATE
def noise(seconds,lo,hi):
    sos=signal.butter(2,[lo,hi],fs=RATE,btype='bandpass',output='sos')
    x=signal.sosfilt(sos,rng.standard_normal(nsec(seconds)))
    return x/max(np.std(x),1e-8)
def edge(x,fade_in=.08,fade_out=.1):
    x=x.copy()
    n=min(nsec(fade_in),len(x)); m=min(nsec(fade_out),len(x))
    if n: x[:n]*=np.linspace(0,1,n)**2
    if m: x[-m:]*=np.linspace(1,0,m)**2
    return x
def add(dst,at,x):
    i=max(0,nsec(at)); n=min(len(x),len(dst)-i)
    if n>0: dst[i:i+n]+=x[:n]
def breeze(seconds,level=.08,lo=70,hi=430,swells=.3):
    t=tsec(seconds)
    gust=.65+.25*np.sin(2*np.pi*.31*t+.5)+.10*np.sin(2*np.pi*.79*t)
    gust*=1+swells*t/max(seconds,.1)
    return level*noise(seconds,lo,hi)*gust + level*.24*noise(seconds,600,1500)*gust
def rain(seconds,level=.09):
    return level*(.62*noise(seconds,850,4800)+.38*noise(seconds,3300,9600))
def chirp(seconds=.18,pitch=2800):
    # Natural bird-like sweep, not a tune: single nonpitched-in-context wildlife call.
    t=tsec(seconds)
    f=pitch + 430*np.sin(np.pi*t/seconds) + 120*np.sin(2*np.pi*12*t)
    ph=2*np.pi*np.cumsum(f)/RATE
    return edge(.036*(np.sin(ph)+.13*np.sin(2*ph))*np.sin(np.pi*t/seconds)**2,.014,.04)
def cloth(seconds):
    t=tsec(seconds)
    env=np.sin(np.pi*t/seconds)**1.4*(.65+.35*np.sin(2*np.pi*7*t)**2)
    return .095*noise(seconds,350,3800)*env
def ring():
    t=tsec(.75)
    x=np.zeros_like(t)
    # Inharmonic damped metal partials (a physical ring touching a surface), no melody.
    for f,a,decay in ((1180,.081,12),(2413,.065,9),(3821,.032,15),(4917,.024,24)):
        x += a * np.sin(2*np.pi*f*t)*np.exp(-decay*t)
    x+=.048*noise(.75,1000,6800)*np.exp(-42*t)
    return edge(x,.003,.08)
def step():
    t=tsec(.24)
    x=.1*noise(.24,90,560)*np.exp(-14*t)+.075*noise(.24,700,4200)*np.exp(-19*t)
    return edge(x,.004,.035)
def thunder(duration=2.8):
    t=tsec(duration)
    envelope=(1-np.exp(-12*t))*np.exp(-1.45*t)
    low=.15*noise(duration,33,185)*envelope
    higher=.038*noise(duration,210,980)*envelope*(.7+.3*np.sin(2*np.pi*1.2*t)**2)
    return edge(low+higher,.02,.25)
def rubble():
    x=np.zeros(nsec(.8))
    for at,amp in ((.04,.8),(.13,.65),(.29,.75),(.48,.4)):
        add(x,at,step()*amp)
    return edge(x,.01,.1)
def fire(seconds):
    x=.016*noise(seconds,380,2300)
    for at in rng.uniform(.03,seconds-.03,int(seconds*14)):
        t=tsec(.065)
        add(x,at,.026*noise(.065,1300,6900)*np.exp(-85*t))
    return x

def write(name, x, fin=.09, fout=.12):
    x=edge(x,fin,fout)
    # Soft peak limiting. Match originals at comfortable audible narration-free level.
    x=.49*np.tanh(x/.49)
    with tempfile.TemporaryDirectory() as temp:
        wav=Path(temp)/"sound.wav"
        with wave.open(str(wav),'wb') as f:
            f.setnchannels(1); f.setsampwidth(2); f.setframerate(RATE)
            f.writeframes(np.round(np.clip(x,-.98,.98)*32767).astype('<i2').tobytes())
        subprocess.run(["ffmpeg","-nostdin","-v","error","-y","-i",str(wav),"-c:a","libvorbis","-q:a","4","-map_metadata","-1",str(DEST/name)],check=True)
    print(name, len(x)/RATE, "s", (DEST/name).stat().st_size, "bytes peak",round(float(np.max(np.abs(x))),3))

x=breeze(6,.043,105,530,.1)
for at,d,p in ((.45,.16,3050),(.83,.12,2920),(2.25,.19,3270),(4.37,.15,2980),(4.61,.13,3320)):
    add(x,at,chirp(d,p))
add(x,3.65,cloth(.66)*.28)
write("01_palace.ogg",x,.18,.32)
x=breeze(8,.037,90,450,.05)
for at,d in ((.85,1.2),(2.0,.9),(5.0,1.3)):add(x,at,cloth(d)*.8)
add(x,2.65,ring())
add(x,3.04,ring()*.42)
add(x,6.18,step()*.27)
write("02_ring.ogg",x,.18,.23)
x=breeze(5.5,.095,45,420,.2)+rain(5.5,.061)
add(x,1.02,thunder(3.6))
add(x,3.8,rubble()*.62)
write("03_storm.ogg",x,.11,.09)
x=breeze(5.5,.088,52,390,.12)+rain(5.5,.055)+fire(5.5)
add(x,.58,thunder(3.3)*.74)
add(x,2.42,cloth(.9)*.86)
add(x,3.72,step()*.52)
# Wind rises, then hard in-engine silence before harm; absolutely no impact, scream, or child distress.
write("04_captives.ogg",x,.1,.004)
x=breeze(8,.054,85,520,.62)
for at,amp in ((.7,.8),(1.55,.74),(2.37,.85),(3.25,.80),(4.12,.75),(5.05,.67)):
    add(x,at,step()*amp)
add(x,3.4,cloth(1.8)*.44)
for at,d,p in ((5.8,.16,2810),(6.10,.11,3200)):
    add(x,at,chirp(d,p)*.72)
write("05_heir.ogg",x,.22,.35)
