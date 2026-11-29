/*
 * ZSHXJ · soundtrack replacement, no synthesized ambient white noise.
 * The uploaded MP3 is played locally and loops; original step, chisel and
 * interaction sound effects are kept in the same createSound() public API.
 *
 * Import the independent interface adjustments (map cursor and scores nav)
 * from the sound module so no user-modified index.html/app.js is overwritten.
 */
import './zshxj-interface-polish.js?v=1';

const MUSIC_URL='/assets/audio/zshxj-background-score.mp3';
const BACKGROUND_VOLUME=.27;
const WATER_MODES=new Set(['rain','water','water-night','mist']);

export function createSound(){
  let mode='map';
  let enabled=true;
  let started=false;
  let destroyed=false;

  // HTMLAudioElement lives across SPA routes. No cloud link, no temp file.
  const music=new Audio(MUSIC_URL);
  music.loop=true;
  music.preload='auto';
  music.volume=BACKGROUND_VOLUME;
  music.setAttribute('aria-hidden','true');
  music.playsInline=true;

  // Effects use the original WebAudio bus, but they no longer start
  // continuous pink-noise layers or the procedural pentatonic ambience loop.
  let ctx=null, bus=null, master=null, roomSend=null, noise=null;
  let analyser=null, samples=null;

  function musicState(){
    if(destroyed || !enabled || !started || document.hidden){
      if(!music.paused)music.pause();
      return;
    }
    if(music.paused){
      // Browser autoplay rules are respected: start() is invoked by the
      // project's original pointerdown / click / settings user gestures.
      void music.play().catch(error=>{
        if(error?.name!=='NotAllowedError' && error?.name!=='AbortError')
          console.warn('[ZSHXJ] 背景音乐暂未播放:',error);
      });
    }
  }

  function initEffects(){
    if(ctx || destroyed)return;
    const Context=window.AudioContext||window.webkitAudioContext;
    if(!Context)return;
    try{
      ctx=new Context();
      master=ctx.createGain();
      master.gain.value=.64;
      bus=ctx.createDynamicsCompressor();
      bus.threshold.value=-26;
      analyser=ctx.createAnalyser();
      analyser.fftSize=256;
      samples=new Float32Array(analyser.fftSize);
      bus.connect(master).connect(analyser).connect(ctx.destination);

      const reverb=ctx.createConvolver();
      const decay=ctx.createBuffer(2,Math.round(ctx.sampleRate*1.25),ctx.sampleRate);
      for(let channel=0;channel<2;channel++){
        const values=decay.getChannelData(channel);
        for(let i=0;i<values.length;i++)
          values[i]=(Math.random()*2-1)*Math.pow(1-i/values.length,4.3)*.34;
      }
      reverb.buffer=decay;
      roomSend=ctx.createGain();
      roomSend.gain.value=.23;
      roomSend.connect(reverb).connect(bus);

      // This buffer is ONLY used for short on-demand UI/step effects.
      // No BufferSource is looped or connected until an effect is requested.
      noise=ctx.createBuffer(1,3*ctx.sampleRate,ctx.sampleRate);
      const data=noise.getChannelData(0);
      let pink=0;
      for(let i=0;i<data.length;i++){
        const white=Math.random()*2-1;
        pink=(pink+.065*white)/1.065;
        data[i]=pink*2.9+white*.23;
      }
    }catch(error){
      console.warn('[ZSHXJ] 短音效初始化失败:',error);
      if(ctx?.state!=='closed')void ctx?.close().catch(()=>{});
      ctx=null;bus=null;master=null;roomSend=null;noise=null;
      analyser=null;samples=null;
    }
  }

  function strike(pitch,duration,volume,style='sine',offset=0){
    if(!ctx||!enabled||document.hidden)return;
    const at=ctx.currentTime+offset;
    const tone=ctx.createOscillator();
    const gain=ctx.createGain();
    tone.type=style;
    tone.frequency.value=pitch;
    const dark=ctx.createBiquadFilter();
    dark.frequency.value=style==='triangle'?980:5300;
    gain.gain.setValueAtTime(.0001,at);
    gain.gain.exponentialRampToValueAtTime(volume,at+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
    tone.connect(dark).connect(gain).connect(bus);
    if(roomSend)gain.connect(roomSend);
    tone.start(at);
    tone.stop(at+duration+.025);
  }

  function texture({frequency=420,q=.9,duration=.13,volume=.065,
                    pitch=null,position=0}={}){
    if(!ctx||!noise||!enabled||document.hidden)return;
    const at=ctx.currentTime;
    const source=ctx.createBufferSource();
    source.buffer=noise;
    const filter=ctx.createBiquadFilter();
    filter.type='bandpass';filter.frequency.value=frequency;filter.Q.value=q;
    const gain=ctx.createGain();
    gain.gain.setValueAtTime(.0002,at);
    gain.gain.exponentialRampToValueAtTime(volume,at+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
    const pan=ctx.createStereoPanner();
    pan.pan.value=position;
    source.connect(filter).connect(gain).connect(pan).connect(bus);
    source.start(at,Math.random()*2.2,duration+.02);
    if(pitch)strike(pitch,duration*1.35,volume*.35);
  }

  function start(){
    if(!enabled||destroyed)return;
    started=true;
    initEffects();
    if(ctx?.state==='suspended')void ctx.resume().catch(()=>{});
    musicState();
  }

  function updateEnabled(value,begin=true){
    enabled=Boolean(value);
    if(enabled && begin)start();
    if(master && ctx?.state!=='closed')
      master.gain.setTargetAtTime(enabled && !document.hidden ? .64 : 0,ctx.currentTime,.07);
    musicState();
  }

  function onVisibility(){
    if(master && ctx?.state!=='closed')
      master.gain.setTargetAtTime(enabled && !document.hidden ? .64 : 0,ctx.currentTime,.07);
    musicState();
  }
  document.addEventListener('visibilitychange',onVisibility);
  window.addEventListener('pagehide',event=>{
    if(event.persisted)return;
    destroyed=true;
    music.pause();
    document.removeEventListener('visibilitychange',onVisibility);
    if(ctx && ctx.state!=='closed')void ctx.close().catch(()=>{});
  });

  return {
    start,
    level(){
      if(!analyser||!enabled||ctx?.state!=='running')return 0;
      analyser.getFloatTimeDomainData(samples);
      let square=0;
      for(const sample of samples)square+=sample*sample;
      return Math.min(1,Math.sqrt(square/samples.length)*13);
    },
    mode(value){
      mode=value;
      // Keep one consistent score across the world map and all five chapters.
      musicState();
    },
    enabled:updateEnabled,
    step(){
      const water=WATER_MODES.has(mode);
      texture({frequency:(water?670:380)+Math.random()*190,
        q:.7,duration:water?.15:.12,volume:.16,
        position:Math.random()*.35-.17});
      texture({frequency:water?1780:1200,q:1.3,duration:.055,volume:.036});
    },
    chisel(){
      strike(685,.75,.026);
      strike(1194,.46,.016,'triangle',.009);
      texture({frequency:3000,q:1.6,duration:.061,volume:.089});
    },
    ui(which){
      if(which==='transition'){
        texture({frequency:560,q:.53,duration:.49,volume:.12});
        strike(392,1.24,.05,'triangle',.09);
        strike(587.3,1.05,.033,'sine',.18);
      }else if(which==='finish'){
        strike(293.66,1.3,.048,'triangle');
        strike(440,1.72,.036,'sine',.12);
        strike(587.33,1.6,.026,'sine',.24);
      }else{
        strike(which==='open'?523.25:659.25,.42,
          which==='open'?.033:.019);
        texture({frequency:1810,q:.65,duration:.075,volume:.037});
      }
    }
  };
}
