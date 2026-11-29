
const environments = {
  map: [210, .12, 800, .04], morning: [410, .11, 1400, .065], mist: [580, .13, 1650, .055],
  dust: [360, .08, 1900, .03], dim: [210, .09, 1100, .04], rain: [800, .14, 3400, .12],
  water: [780, .13, 2800, .11], 'water-night': [400, .12, 2200, .09],
  wind: [500, .19, 1850, .10], banners: [420, .14, 1600, .08],
  'night-watch': [310, .14, 1800, .08], embers: [280, .08, 1600, .055],
};

export function createSound() {
  let ctx, master, airFilter, airVol, detailFilter, detailVol, noise, bus, timer, analyser, samples, roomSend;
  let mode='map';
  let enabled=true;
  let phraseAt=0;
  let note=0;
  const pentatonic=[146.83,174.61,196,220,261.63,293.66,261.63,196];

  function ramp(node, value, seconds=.27) {
    node.setTargetAtTime(value,ctx.currentTime,seconds);
  }

  function update() {
    if (!ctx) return;
    const [low,volume,high,soft]=environments[mode] || environments.map;
    ramp(airFilter.frequency,low);
    ramp(detailFilter.frequency,high);
    ramp(airVol.gain,volume);
    ramp(detailVol.gain,soft);
    ramp(master.gain,enabled && !document.hidden ? .64 : 0,.07);
  }

  function oscillateGain(gain, speed, depth) {
    const rate=ctx.createOscillator();
    const scale=ctx.createGain();
    rate.frequency.value=speed;
    scale.gain.value=depth;
    rate.connect(scale).connect(gain.gain);
    rate.start();
  }

  function noiseLayer(type,frequency,volume) {
    const source=ctx.createBufferSource();
    source.buffer=noise;
    source.loop=true;
    const filter=ctx.createBiquadFilter();
    filter.type=type;
    filter.frequency.value=frequency;
    filter.Q.value=.65;
    const gain=ctx.createGain();
    gain.gain.value=volume;
    source.connect(filter).connect(gain).connect(bus);
    source.start(0,Math.random()*1.5);
    return [filter,gain];
  }

  function strike(pitch, duration, volume, style='sine', offset=0) {
    if(!ctx || !enabled || document.hidden) return;
    const t=ctx.currentTime+offset;
    const tone=ctx.createOscillator();
    const gain=ctx.createGain();
    tone.type=style;
    tone.frequency.value=pitch;
    const dark=ctx.createBiquadFilter();
    dark.frequency.value=style==='triangle'?980:5300;
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.exponentialRampToValueAtTime(volume,t+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    tone.connect(dark).connect(gain).connect(bus);
    gain.connect(roomSend);
    tone.start(t);
    tone.stop(t+duration+.025);
  }

  function texture({frequency=420, q=.9, duration=.13, volume=.065, pitch=null, position=0}={}) {
    if (!ctx || !enabled || document.hidden) return;
    const t=ctx.currentTime;
    const source=ctx.createBufferSource();
    source.buffer=noise;
    const filter=ctx.createBiquadFilter();
    filter.type='bandpass';
    filter.frequency.value=frequency;
    filter.Q.value=q;
    const gain=ctx.createGain();
    gain.gain.setValueAtTime(.0002,t);
    gain.gain.exponentialRampToValueAtTime(volume,t+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    const pan=ctx.createStereoPanner();
    pan.pan.value=position;
    source.connect(filter).connect(gain).connect(pan).connect(bus);
    source.start(t,Math.random()*2.2,duration+.02);
    if(pitch) strike(pitch,duration*1.35,volume*.35);
  }

  function ambience() {
    if(!ctx || !enabled || document.hidden) return;
    const now=ctx.currentTime;
    if (now>=phraseAt) {
      const root=pentatonic[note++ % pentatonic.length];
      strike(root,2.65,.032,'triangle');
      strike(root*2,1.42,.012,'sine',.05);
      if(note%4===1) strike(root*.5,3.2,.026,'sine',.14);
      phraseAt=now+(mode==='map' ? 2.4 : 3.3)+Math.random()*1.8;
    }
    if(['embers','night-watch','banners'].includes(mode) && Math.random()<.49) {
      texture({frequency:1800+Math.random()*1650, duration:.08,volume:.038,position:.36});
    }
    if(['water','water-night','rain'].includes(mode) && Math.random()<.54) {
      texture({frequency:1320+Math.random()*1600,duration:.24,volume:.045,position:Math.random()*1.5-.75});
    }
    if(mode==='morning' && Math.random()<.15) {
      strike(1620+Math.random()*390,.16,.011);
      strike(2280,.19,.009,'sine',.17);
    }
  }

  function start() {
    if(!enabled) return;
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio) return;
    if(!ctx) {
      ctx=new Audio();
      master=ctx.createGain();
      master.gain.value=0;
      bus=ctx.createDynamicsCompressor();
      bus.threshold.value=-26;
      analyser=ctx.createAnalyser();
      analyser.fftSize=256;
      samples=new Float32Array(analyser.fftSize);
      bus.connect(master).connect(analyser).connect(ctx.destination);
      const reverb=ctx.createConvolver();
      const decay=ctx.createBuffer(2,Math.round(ctx.sampleRate*1.25),ctx.sampleRate);
      for(let channel=0;channel<2;channel++){
        const signal=decay.getChannelData(channel);
        for(let i=0;i<signal.length;i++){
          signal[i]=(Math.random()*2-1)*Math.pow(1-i/signal.length,4.3)*.34;
        }
      }
      reverb.buffer=decay;
      roomSend=ctx.createGain();
      roomSend.gain.value=.23;
      roomSend.connect(reverb).connect(bus);
      noise=ctx.createBuffer(1,3*ctx.sampleRate,ctx.sampleRate);
      const data=noise.getChannelData(0);
      let pink=0;
      for(let i=0;i<data.length;i++) {
        const white=Math.random()*2-1;
        pink=(pink+.065*white)/1.065;
        data[i]=pink*2.9+white*.23;
      }
      [airFilter,airVol]=noiseLayer('lowpass',210,.1);
      [detailFilter,detailVol]=noiseLayer('bandpass',2100,.07);
      oscillateGain(airVol,.16,.036);
      oscillateGain(detailVol,.23,.023);
      timer=setInterval(ambience,365);
      update();
    }
    if(ctx.state==='suspended') void ctx.resume().catch(()=>{});
  }

  document.addEventListener('visibilitychange',update);
  window.addEventListener('pagehide',event=>{
    if(event.persisted) return;
    if(timer) clearInterval(timer);
    if (ctx && ctx.state!=='closed') void ctx.close();
  });

  return {
    start,
    level() {
      if (!analyser || !enabled || ctx.state!=='running') return 0;
      analyser.getFloatTimeDomainData(samples);
      let square=0;
      for(const sample of samples)square+=sample*sample;
      return Math.min(1,Math.sqrt(square/samples.length)*13);
    },
    mode(value) { mode=value;update(); },
    enabled(value, begin=true) { enabled=value;if(value && begin)start();update(); },
    step() {
      const water=['rain','water','water-night','mist'].includes(mode);
      texture({frequency:(water?670:380)+Math.random()*190,q:.7,duration:water?.15:.12,volume:.16,position:Math.random()*.35-.17});
      texture({frequency:water?1780:1200,q:1.3,duration:.055,volume:.036});
    },
    chisel() {
      strike(685,.75,.026);
      strike(1194,.46,.016,'triangle',.009);
      texture({frequency:3000,q:1.6,duration:.061,volume:.089});
    },
    ui(which) {
      if(which==='transition'){
        texture({frequency:560,q:.53,duration:.49,volume:.12});
        strike(392,1.24,.05,'triangle',.09);
        strike(587.3,1.05,.033,'sine',.18);
      } else if(which==='finish'){
        strike(293.66,1.3,.048,'triangle');
        strike(440,1.72,.036,'sine',.12);
        strike(587.33,1.6,.026,'sine',.24);
      } else {
        strike(which==='open'?523.25:659.25,.42,which==='open'?.033:.019);
        texture({frequency:1810,q:.65,duration:.075,volume:.037});
      }
    }
  };
}
