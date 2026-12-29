(() => {
  const $=id=>document.getElementById(id);
  const params=new URLSearchParams(location.search);
  const stage=params.get('stage')==='1';
  document.body.classList.toggle('stage',stage);
  document.body.classList.toggle('green',stage&&params.get('green')==='1');
  const emotions=['normal','happy','surprise','sad','angry'];
  const canvas=$('avatar'),ctx=canvas.getContext('2d'),images=new Map();
  let emotion='normal',manual=false,localTalk=false,remoteTalk=false,remoteUntil=0;
  let blinkEnd=0,nextBlink=0,stream,context,node,source,silent,starting=false;
  let channel;
  try{
    const saved=localStorage.getItem('pekeneko-emotion');
    if(emotions.includes(saved))emotion=saved;
    channel=new BroadcastChannel('pekeneko-avatar');
  }catch{}
  function broadcast(message){if(channel)channel.postMessage(message)}
  function updateButtons(){
    for(const b of document.querySelectorAll('[data-emotion]')){
      const active=b.dataset.emotion===emotion;
      b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
    }
  }
  function select(e,share=true){
    if(!emotions.includes(e))return;
    emotion=e;updateButtons();warm(e);
    if(share){try{localStorage.setItem('pekeneko-emotion',e)}catch{};broadcast({type:'emotion',emotion:e})}
  }
  function image(e,b,t){
    const key=e+'-'+Number(b)+'-'+Number(t);
    if(!images.has(key)){
      const im=new Image();im.src=key+'.png';images.set(key,im);
    }
    return images.get(key);
  }
  function warm(e){for(const b of [false,true])for(const t of [false,true])image(e,b,t)}
  warm('normal');warm(emotion);updateButtons();
  function blink(share=true){blinkEnd=performance.now()+170;if(share)broadcast({type:'blink'})}
  function voice(on){broadcast({type:'voice',talk:on})}
  if(channel)channel.onmessage=({data:d})=>{
    if(!d)return;
    if(d.type==='emotion')select(d.emotion,false);
    if(d.type==='blink')blink(false);
    if(d.type==='voice'){remoteTalk=!!d.talk;remoteUntil=performance.now()+300}
    if(d.type==='hello')broadcast({type:'emotion',emotion});
  };
  broadcast({type:'hello'});
  window.addEventListener('storage',e=>{if(e.key==='pekeneko-emotion')select(e.newValue,false)});
  function resize(){
    const r=canvas.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);
    canvas.width=Math.max(1,Math.round(r.width*dpr));canvas.height=Math.max(1,Math.round(r.height*dpr));
  }
  new ResizeObserver(resize).observe(canvas);resize();
  function frame(t){
    if(!nextBlink)nextBlink=t+2600+Math.random()*2600;
    if(t>=nextBlink){blink(false);nextBlink=t+(Math.random()<.13?230:2700+Math.random()*3000)}
    const b=t<blinkEnd,talk=manual||localTalk||(remoteTalk&&t<remoteUntil);
    let im=image(emotion,b,talk);
    if(!im.complete||!im.naturalWidth)im=image('normal',b,talk);
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);
    if(im.complete&&im.naturalWidth){
      const w=canvas.width,h=canvas.height,s=Math.min(w/900,h/1184);
      ctx.save();ctx.translate((w-900*s)/2,(h-1184*s)/2);ctx.scale(s,s);ctx.translate(18,16);
      const breath=Math.sin(t*2*Math.PI/3900);
      ctx.translate(432,1152);ctx.scale(1-.0025*breath,1+.0045*breath);ctx.translate(-432,-1152);
      const k=.048*Math.sin(t*2*Math.PI/2600)+.012*Math.sin(t*2*Math.PI/1100);
      ctx.drawImage(im,0,112,864,1040,0,112,864,1040);
      ctx.save();ctx.transform(1,0,-k,1,112*k,0);
      ctx.drawImage(im,0,0,864,113,0,0,864,113);ctx.restore();ctx.restore();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  $('emotions').addEventListener('click',e=>{
    const b=e.target.closest('[data-emotion]');if(b)select(b.dataset.emotion);
  });
  $('blink').addEventListener('click',()=>blink());
  const talkButton=$('talk');
  function mouth(on){manual=on;talkButton.classList.toggle('active',on);voice(on||localTalk)}
  talkButton.addEventListener('pointerdown',e=>{talkButton.setPointerCapture(e.pointerId);mouth(true)});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])talkButton.addEventListener(event,()=>mouth(false));
  talkButton.addEventListener('keydown',e=>{if(e.key===' '){e.preventDefault();mouth(true)}});
  talkButton.addEventListener('keyup',e=>{if(e.key===' '){e.preventDefault();mouth(false)}});
  window.addEventListener('blur',()=>{if(manual)mouth(false)});
  window.addEventListener('keydown',e=>{
    if(e.target.matches('input,textarea'))return;
    if(e.key>='1'&&e.key<='5')select(emotions[Number(e.key)-1]);
    if(e.key.toLowerCase()==='b'&&!e.repeat)blink();
    if(e.key.toLowerCase()==='m'&&!e.repeat)toggleMic();
  });
  if(stage)canvas.addEventListener('click',()=>toggleMic());
  const threshold=$('threshold');
  function showThreshold(){$('thresholdValue').textContent=Number(threshold.value).toFixed(3)}
  threshold.addEventListener('input',showThreshold);showThreshold();
  async function stop(){
    if(stream)stream.getTracks().forEach(t=>t.stop());
    if(context)await context.close().catch(()=>{});
    stream=context=node=source=silent=null;localTalk=false;voice(manual);
    $('level').style.width='0%';$('mic').textContent='マイクを開始';$('status').textContent='マイク停止中';
  }
  async function toggleMic(){
    if(starting)return;
    if(stream){await stop();return}
    starting=true;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
      context=new AudioContext();await context.audioWorklet.addModule('meter.js');
      source=context.createMediaStreamSource(stream);node=new AudioWorkletNode(context,'voice-meter');
      silent=context.createGain();silent.gain.value=0;
      source.connect(node);node.connect(silent);silent.connect(context.destination);
      let hold=0;
      node.port.onmessage=e=>{
        const level=Number(e.data)||0,now=performance.now();
        if(level>=Number(threshold.value)){localTalk=true;hold=now+140}
        else if(now>hold)localTalk=false;
        $('level').style.width=Math.min(100,level*900)+'%';
        $('status').textContent=localTalk?'音声を検出中':'マイク動作中';
        voice(manual||localTalk);
      };
      await context.resume();$('mic').textContent='マイクを停止';$('status').textContent='マイク動作中';
    }catch{
      await stop();$('status').textContent='マイクを開始できません。ブラウザーの許可と入力機器を確認してください。';
    }finally{starting=false}
  }
  $('mic').addEventListener('click',toggleMic);
})();
