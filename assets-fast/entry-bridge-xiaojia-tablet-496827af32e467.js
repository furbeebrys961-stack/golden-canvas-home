window.__decodedAssetRoot=new URL("金秋画卷_素材/",document.baseURI).href;
(()=>{"use strict";
const root=()=>new URL('backend/',window.__decodedAssetRoot||document.baseURI);
let loadedAudio=false,audioPending=null,worldPending=null,styleReady=false,armed=false,started=false,revealOnce=false,activationRecovered=false;
const status=window.__decodedBackendTimes={};
function mark(k){status[k]=performance.now()}
function src(name){
 return new Promise((resolve,reject)=>{const el=document.createElement('script');el.async=false;el.src=new URL(name,root()).href;el.onload=()=>resolve();el.onerror=()=>reject(Error('Cannot load native '+name));document.head.append(el)});
}

// Data only: no renderer, no audio, no canvas, no native world DOM here.
// Host may call only in the existing window after retiring the gift and before the native movie.
let scenePending=null,primeDataRequested=false,dataWorldStarted=false;
const dataStats=window.__decodedDataTimes={imageStarted:0,imageDecoded:0,imageFailed:0,imageReused:0,imageNativeFallback:0,meshReused:0};
function dataMark(name){dataStats[name]=performance.now()}
function nextTask(){return new Promise(resolve=>setTimeout(resolve,0))}
async function exactBase64(s){
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s);
 // Native decoder fallback, exact same bytes; chunk boundaries are base64 aligned.
 const chunk=1<<18,padding=s.endsWith('==')?2:s.endsWith('=')?1:0;
 const bytes=new Uint8Array(Math.floor(s.length*3/4)-padding);
 let pos=0;
 for(let i=0;i<s.length;i+=chunk){const raw=atob(s.slice(i,i+chunk));for(let j=0;j<raw.length;j++)bytes[pos++]=raw.charCodeAt(j);if(i+chunk<s.length)await nextTask()}
 if(pos!==bytes.byteLength)throw Error('Native base64 length mismatch');
 return bytes;
}
function primePrepared(source){
 if(!source||source.stream||(!source.bin&&!source.binUrl)||!source.tex||dataWorldStarted)return;
 let identity=source;
 const mesh=async()=>{
  const bytes=source.binUrl?await fetch(source.binUrl,{cache:"force-cache",priority:"high"}).then(r=>{if(!r.ok)throw Error("Geometry "+r.status);return r.arrayBuffer()}):await exactBase64(source.bin);
  dataStats.meshCompressedBytes=bytes.byteLength;
  const result=await (window.__goldBoot?.gunzipGeometry?window.__goldBoot.gunzipGeometry(bytes,"scene"):new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  if(!result.byteLength)throw Error('Empty native geometry');
  dataStats.meshBytes=result.byteLength;dataMark('meshPrepared');return result;
 };
 let meshPromise=mesh().catch(error=>{dataStats.meshError=String(error);return null});
 const entries=new Map(Object.entries(source.tex).map(([key,url])=>[key,{key,url,state:'queued',promise:null}]));
 // Spend the available data-only interval on the biggest original images first.
 const work=[...entries.values()].sort((a,b)=>b.url.length-a.url.length);
 let cursor=0,released=false;
 function image(entry){
  entry.state='loading';dataStats.imageStarted++;
  entry.promise=(async()=>{
   const img=document.createElementNS('http://www.w3.org/1999/xhtml','img');
   if(!/^data:/i.test(entry.url))img.crossOrigin='anonymous';
   img.src=entry.url;
   // Decoded HTMLImageElement is exactly the original Three ImageLoader input type.
   if(typeof img.decode==='function')await img.decode();
   else if(!img.complete)await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject});
   if(!img.naturalWidth||!img.naturalHeight)throw Error('Native image decode failed');
   entry.state='ready';dataStats.imageDecoded++;return img;
  })().catch(error=>{entry.state='failed';dataStats.imageFailed++;return null});
  return entry.promise;
 }
 async function worker(){
  while(!dataWorldStarted&&!released&&cursor<work.length){
   const entry=work[cursor++];if(entry.state!=='queued')continue;
   await image(entry);
   if(!dataWorldStarted)await nextTask();
  }
 }
 for(let k=0;k<3;k++)void worker();
 window.__decodedDataPrep={
  takeMesh(candidate){
   if(released||identity!==candidate||!meshPromise)return null;
   dataStats.meshReused++;dataMark('meshClaimed');
   const p=meshPromise;meshPromise=null;return p;
  },
  takeImage(candidate,key,url){
   if(released||identity!==candidate)return null;
   const item=entries.get(key);
   if(!item||item.url!==url||item.state==='failed'||item.state==='native')return null;
   if(item.state==='queued'){item.state='native';dataStats.imageNativeFallback++;return null;}
   if(item.state==='loading'||item.state==='ready'){dataStats.imageReused++;return item.promise;}
   return null;
  },
  release(candidate){
   if(identity!==candidate)return;
   released=true;identity=null;meshPromise=null;entries.clear();work.length=0;dataMark('released');window.__decodedDataPrep=null;
  }
 };
 dataMark('prepBegan');
}
async function readSceneParts(){for(const n of ["scene-head.js","scene-mesh.js","scene-maps-1.js","scene-join.js"])await src(n)}
function sceneOnce(){
 if(!scenePending){
  dataMark('sceneRequested');
  scenePending=readSceneParts().then(()=>{
   if(!window.B2)throw Error('Native source data missing');
   mark('sceneData');dataMark('sceneLoaded');
   if(primeDataRequested&&!dataWorldStarted)primePrepared(window.B2);
  });
 }
 return scenePending;
}
window.__decodedDataPrime=function(){
 if(dataWorldStarted||started)return sceneOnce();
 primeDataRequested=true;dataMark('primeRequested');return sceneOnce();
};
function css(name){return new Promise((resolve,reject)=>{const el=document.createElement('link');el.rel='stylesheet';el.href=new URL(name,root()).href;el.onload=resolve;el.onerror=()=>reject(Error('Cannot load native CSS'));document.head.append(el)})}
let contextReserved=false;
const goldAudioContexts=new Map;
const goldAudioLog=window.__goldAudioRecovery=[];
window.__goldTrackAudio=(ctx,resume)=>{if(ctx&&!goldAudioContexts.has(ctx))goldAudioContexts.set(ctx,resume||(()=>ctx.resume()));else if(ctx&&resume)goldAudioContexts.set(ctx,resume);return ctx};
function resumeTracked(event){
 if(!event?.isTrusted||document.hidden)return;
 for(const [ctx,resume] of goldAudioContexts){
  if(ctx.state==='closed'){goldAudioContexts.delete(ctx);continue}
  if(ctx.state==='running')continue;
  const from=ctx.state,record={at:performance.now(),event:event.type,from,result:'pending'};goldAudioLog.push(record);if(goldAudioLog.length>50)goldAudioLog.shift();
  // Fresh trusted completion may succeed where the preceding pointerdown/pending resume did not.
  try{const result=resume();Promise.resolve(result).then(()=>{record.result=ctx.state},()=>{record.result='rejected:'+ctx.state});setTimeout(()=>{if(record.result==='pending')record.result='timeout:'+ctx.state},1500)}catch{record.result='throw:'+ctx.state}
 }
}
function prepCtx() {
 if(contextReserved)return;contextReserved=true;
 window.__houseEarlyCtx=window.__houseEarlyCtx||{};
 window.__houseTake=(k,C,opts)=>{let ctx=window.__houseEarlyCtx[k];if(ctx){delete window.__houseEarlyCtx[k];return window.__goldTrackAudio(ctx);}return window.__goldTrackAudio(new C(opts))};
 const C=window.AudioContext||window.webkitAudioContext;
 if(!C)return;
 for(const [key,opts] of [['world',{latencyHint:'playback'}],['effects',{latencyHint:'interactive'}],['score',undefined],['records',{latencyHint:'playback'}]])try{const ctx=new C(opts);window.__houseEarlyCtx[key]=ctx;window.__goldTrackAudio(ctx);ctx.resume().catch(()=>{})}catch{}
}
window.__lpWorldReady=false;
window.__lpIntroEnabled=true;
window.__lpIntroTimes={};
window.__lpSoundAssets={};
window.__decodedPrime=function(){
 if(!audioPending){audioPending=src('audio-yiyu-r3-45a6d70bd0487d.js').then(()=>{loadedAudio=true;mark("audioModule")});}
 return audioPending;
};
function lpGiftRecordPrime(event){
 if(!event?.isTrusted||document.hidden)return;
 let el=window.__lpGiftRecordElement;
 if(!el){el=new Audio;el.preload="auto";el.setAttribute("playsinline","");el.src="data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YSADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";window.__lpGiftRecordElement=el}
 if(el.dataset.recordSlot||el.__lpGestureUnlocked)return;
 // Some touch browsers activate only on pointerup/touchend. A failed initial
 // pointerdown is not latched; retry the same silent element on that real completion.
 try{el.play()?.then(()=>{el.__lpGestureUnlocked=true;if(!el.dataset.recordSlot)el.pause()},()=>{})}catch{}
}
window.__decodedReserve=function(event){lpGiftRecordPrime(event);if(!event?.isTrusted||armed||contextReserved)return;prepCtx();activationRecovered=!!navigator.userActivation?.isActive;};
window.__decodedArm=function(event){lpGiftRecordPrime(event);
 if(armed || !(event?.isTrusted||navigator.userActivation?.isActive))return;
 armed=true;mark('accepted');window.__houseAccepted=true;window.__houseIntent=true;window.__houseAcceptedAt=performance.now();
 prepCtx();
 activationRecovered=activationRecovered||!!navigator.userActivation?.isActive;
 // Audio module is normally ready from the letter stage; constructor adoption preserves activation if it isn't.
 if(loadedAudio)window.__decodedAudioArm(event);
 else window.__decodedPrime().then(()=>window.__decodedAudioArm(event));
};
// Touch browsers may activate on the pointerup/touchend of the same physical tap, not pointerdown.
// Recover on that real trusted event while retaining the same native contexts.
function recoverActivation(event){
 if(!event.isTrusted||document.hidden)return;
 if(armed||contextReserved)lpGiftRecordPrime(event);resumeTracked(event);
 if((armed||contextReserved)&&!activationRecovered){activationRecovered=true;mark('activationRecovered')}
 if(armed&&loadedAudio&&!window.__decodedAudioState?.()?.unlocked)window.__decodedAudioArm(event);
}
for(const kind of ['pointerup','touchend','click','keydown'])window.addEventListener(kind,recoverActivation,{capture:true,passive:true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){goldAudioLog.push({at:performance.now(),event:'foreground',states:[...goldAudioContexts.keys()].map(ctx=>ctx.state)});if(goldAudioLog.length>50)goldAudioLog.shift()}});
const secondaryJobs=new Map();
window.__decodedSecondaryEnsure=function(kind="tv"){
 const files=kind==="globe"?["secondary-assets-2.js"]:["secondary-assets-1.js","secondary-assets-2.js"];
 return Promise.all(files.map(name=>{if(!secondaryJobs.has(name)){let p=src(name).catch(e=>{secondaryJobs.delete(name);throw e});secondaryJobs.set(name,p);}return secondaryJobs.get(name)})).then(()=>{mark("secondaryAssets")});
};
window.__decodedFilmStart=function(video){
 if(started)return;started=true;dataWorldStarted=true;dataMark('filmStart');mark('filmStart');window.__houseStartedAt=performance.now();
 document.documentElement.classList.add('lp-intro-active');
 window.__decodedPrime().then(()=>window.__decodedAudioFilm(video));
 // Run native world startup only after real video frame presentation.
 worldPending=(async()=>{
  await css('native.css');await src('body.js');
  await sceneOnce();
  await src('startup-assets.js');mark('startupAssets');
  // install remaining assets while actual native world boot starts; ensure they are present before we surface interaction.
  await src('world-xiaojia-tablet-490aca73af84f9.js');mark('worldScript');
  mark('secondaryDeferred');
 })();
 const ready=()=>{requestAnimationFrame(()=>requestAnimationFrame(async()=>{
   try{await worldPending;if(!window.__lpWorldReady||!window.perfB2?.calls||document.querySelector('#cover'))throw Error('Native readiness gate not reached');mark('worldReady');window.__lpIntroTimes.worldReady=performance.now();window.dispatchEvent(new CustomEvent('decoded:world-ready',{detail:{times:{...status}}}));}catch(e){window.dispatchEvent(new CustomEvent('decoded:world-error',{detail:{error:String(e)}}))}
 }))};
 window.addEventListener('linpan:world-ready',ready,{once:true});
 window.addEventListener('linpan:world-error',e=>window.dispatchEvent(new CustomEvent('decoded:world-error',{detail:e.detail})),{once:true});
 worldPending.catch(e=>window.dispatchEvent(new CustomEvent('decoded:world-error',{detail:{error:String(e)}})));
 return worldPending;
};
window.__decodedReveal=function(){
 if(revealOnce||!status.worldReady)return false;revealOnce=true;mark('reveal');
 window.__lpIntroTimes.introDone=window.__lpIntroTimes.start=performance.now();
 window.dispatchEvent(new Event('linpan:intro-done'));
 window.__decodedAudioReveal?.();
 return true;
};
window.__decodedFinish=function(){
 if(!revealOnce)return;mark('release');window.__lpIntroTimes.release=performance.now();
 document.documentElement.classList.add('lp-intro-hud-enter');
 document.documentElement.classList.remove('lp-intro-active');
 window.dispatchEvent(new Event('linpan:intro-release'));
 setTimeout(()=>document.documentElement.classList.remove('lp-intro-hud-enter'),650);
};
})();

/* Native decoded-film presentation only. No synthesized sound, game, renderer or world assets are started by this block while the gift is on screen. */
(()=>{
'use strict';
const root=new URL('金秋画卷_素材/',document.baseURI);
window.__decodedAssetRoot=root.href;
const catalog=[{"name":"tall.mp4","w":1340,"h":1420},{"name":"wide.mp4","w":1280,"h":800},{"name":"mobile.mp4","w":390,"h":844},{"name":"landscape.mp4","w":1920,"h":1080}];
const qa=window.__movieQA={events:[]};
const stamp=(name,detail)=>{const item={name,t:performance.now(),detail};qa.events.push(item);try{performance.mark('roll:'+name);window.dispatchEvent(new CustomEvent('decoded:'+name,{detail:item}));}catch{}};
const pick=()=>{const q=new URLSearchParams(location.search),p=q.get("frame");if(p==="landscape"||p==="portrait")return catalog.find(s=>s.name===(p==="landscape"?"landscape.mp4":"mobile.mp4"));return catalog.reduce((best,s)=>Math.abs(Math.log((innerWidth/innerHeight)/(s.w/s.h)))<Math.abs(Math.log((innerWidth/innerHeight)/(best.w/best.h)))?s:best,catalog[0])};
let selected=null,cacheHref=null,loadAbort=null,filmJob=null,filmKind=null,primeDone=false,pendingStart=false,acceptedAt=0,shell=null,video=null,button=null,sound=null,still=null,started=false,presented=false,backend=false,game=false,filmDone=false,releasing=false,failed=false,mute=false,raf=0;
function urlFor(entry){const u=new URL('media/'+entry.name,root);if(/^https?:$/.test(u.protocol))u.searchParams.set('v',"de21cdee-2ca75c09-5ed10302");return u.href}
/* D: byte-preserving movie intake with recoverable foreground inactivity and optional strict Range resume. */
function makeMovieTransfer(entry,url,onProgress=()=>{},options={}){
 const parts=[],max=entry.size,stallMs=options.stallMs||20000;
 const state={name:entry.name,total:max,received:0,retained:0,phase:'idle',error:'',mode:'chunk-stream'};
 let controller=null,job=null,reason='',last=0,timer=null,discarded=false;
 const notify=(phase,err='')=>{state.phase=phase;state.error=err;onProgress({...state})};
 const reset=()=>{parts.length=0;state.retained=state.received=0};
 const bump=()=>{last=Date.now();onProgress({...state})};
 const check=signal=>{if(signal.aborted||discarded)throw new DOMException('Aborted','AbortError')};
 function pause(kind='paused'){if(!controller)return;reason=kind;controller.abort()}
 function stop(){discarded=true;pause('obsolete');reset()}
 async function finish(blob,signal){
   check(signal);if(blob.size!==max)throw Error('Incorrect original film length');
   if(entry.sha&&globalThis.crypto?.subtle){
     const d=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
     check(signal);if(d!==entry.sha){reset();throw Error('Original film SHA-256 mismatch; retry')}
   }
   parts.length=0;state.received=max;state.retained=0;notify('ready');return blob
 }
 async function streamed(signal){
   const offset=state.retained;
   if(offset===max)return finish(new Blob(parts,{type:'video/mp4'}),signal);
   const headers=new Headers;if(offset)headers.set('Range','bytes='+offset+'-');
   const r=await fetch(url,{signal,headers,priority:'high',cache:'force-cache',credentials:'same-origin'});
   check(signal);last=Date.now();
   if(offset&&r.status===206){
     const c=/^bytes (\d+)-(\d+)\/(\d+)$/i.exec(r.headers.get('Content-Range')||'');
     if(!c||Number(c[1])!==offset||Number(c[2])!==max-1||Number(c[3])!==max){try{await r.body?.cancel()}catch{};reset();throw Error('Invalid Range response; retry full original')}
     state.mode='range-resume'
   }else if(r.status===200){if(offset){reset();state.mode='full-retry';bump()}}
   else{try{await r.body?.cancel()}catch{};if(r.status===416)reset();throw Error('Film HTTP '+r.status)}
   if(!r.body?.getReader){try{await r.body?.cancel()}catch{};state.mode='xhr';return xhr(signal)}
   const reader=r.body.getReader();
   const cancel=()=>{reader.cancel().catch(()=>{})};signal.addEventListener('abort',cancel,{once:true});
   try{
    for(;;){
      check(signal);const {done,value}=await reader.read();check(signal);if(done)break;
      if(!value?.byteLength)continue;
      if(state.retained+value.byteLength>max){reset();throw Error('Film exceeds expected length')}
      parts.push(value);state.retained+=value.byteLength;state.received=state.retained;bump();
    }
    if(state.retained!==max)throw Error('Film ended before original byte length');
    return finish(new Blob(parts,{type:'video/mp4'}),signal);
   }finally{signal.removeEventListener('abort',cancel);try{await reader.cancel()}catch{}}
 }
 function xhr(signal){
   reset();state.mode='xhr'; 
   return new Promise((yes,no)=>{
     const x=new XMLHttpRequest;let done=false;
     const complete=(err,b)=>{if(done)return;done=true;signal.removeEventListener('abort',cancel);err?no(err):yes(b)};
     const cancel=()=>{try{x.abort()}catch{}complete(new DOMException('Aborted','AbortError'))};
     x.open('GET',url,true);x.responseType='blob';
     x.onreadystatechange=()=>{if(x.readyState===2)last=Date.now()};
     x.onprogress=e=>{if(e.loaded>state.received){state.received=Math.min(max,e.loaded);bump()}};
     x.onerror=()=>complete(Error('Film connection interrupted'));x.onabort=()=>complete(new DOMException('Aborted','AbortError'));
     x.onload=()=>{if(x.status!==200||!x.response)return complete(Error('Film HTTP '+x.status));complete(null,x.response)};
     signal.addEventListener('abort',cancel,{once:true});if(signal.aborted){cancel();return}
     try{x.send()}catch(e){complete(e)}
   }).then(b=>finish(b,signal)).catch(e=>{state.received=state.retained=0;throw e});
 }
 function start(){
   if(job)return job;if(discarded)return Promise.reject(Error('Film discarded'));reason='';controller=new AbortController;const signal=controller.signal;
   last=Date.now();notify('loading');timer=setInterval(()=>{if(document.hidden){last=Date.now();return}if(Date.now()-last>=stallMs)pause('stall')},Math.max(10,Math.min(1000,stallMs/4)));
   const run=typeof ReadableStream==='function'&&typeof Response==='function'&&'body'in Response.prototype?streamed(signal):xhr(signal);
   job=run.catch(err=>{
     const kind=signal.aborted?reason:'error';const message=kind==='stall'?'Film stalled: no progress':kind==='paused'?'Paused':kind==='obsolete'?'Obsolete':String(err?.message||err);
     if(discarded)reset();notify(kind==='paused'||kind==='obsolete'?'paused':'error',message);throw Error(message)
   }).finally(()=>{clearInterval(timer);timer=null;job=null;controller=null});
   return job
 }
 return {state,start,pause,stop}
}


const movieFiles={"landscape.mp4":{"size":22140928,"sha":"ff01e529ee9e3d524e0f1b6f2474b742390d882f06f70680414f75b4b1adedd4"},"mobile.mp4":{"size":8648910,"sha":"a9ed84493fe10ef857d2816ea42788c7f8b7c5d9e0d93251c531ea0fc47f0f19"},"tall.mp4":{"size":16789338,"sha":"0b3a7baa7fe6b0eba99d05e1f7b18b93c41a8f371d2136cb591930c6842b394b"},"wide.mp4":{"size":18036983,"sha":"2acc66a5bebd014f3ef9fc679d8bdafc82d761f95df3d432f4a799d132b9937a"}};

let filmTransfer=null,filmProgressAt=0,filmProgressPct=-1;
function filmHint(s=filmTransfer?.state){
 const label=button?.firstElementChild;if(!label||!s)return;
 if(s.phase==='loading'&&pendingStart){label.textContent='画卷正在铺展 · '+Math.floor(s.received/s.total*100)+'%（轻点暂停）'}
 else if(s.phase==='error'){label.textContent='画卷加载中断 · 轻点重试'}
 else if(s.phase==='paused'){label.textContent='画卷已暂停 · 轻点继续'}
}
function filmPrime(retry=false){
 const chosen=shell&&selected?selected:pick(),key=chosen.name;
 if(filmKind!==key){
   filmTransfer?.stop();if(loadAbort)loadAbort.abort();if(cacheHref)URL.revokeObjectURL(cacheHref);
   cacheHref=null;filmJob=null;filmTransfer=null;filmProgressAt=0;filmProgressPct=-1;selected=chosen;filmKind=key;
 }
 if(filmJob)return filmJob;
 selected=chosen;filmKind=key;
 if(!/^https?:$/.test(location.protocol))return filmJob=Promise.resolve(null);
 if(filmTransfer&&!retry&&['paused','error'].includes(filmTransfer.state.phase))return Promise.resolve(null);
 const info=movieFiles[key];
 if(!filmTransfer)filmTransfer=makeMovieTransfer({name:key,...info},urlFor(chosen),s=>{
   if(s.phase==='loading'){
     const pct=Math.floor(100*s.received/s.total),now=performance.now();
     if(pct>=filmProgressPct+5||now-filmProgressAt>=1000){filmProgressPct=pct;filmProgressAt=now;stamp('video-prefetch-progress',{source:key,bytes:s.received,total:s.total,retained:s.retained,mode:s.mode});}
   }
   filmHint(s);
 });
 const current=filmTransfer;
 stamp('video-prefetch-start',{source:key,retained:current.state.retained,early:!!window.__goldBoot?.times?.interactive&&!primeDone});
 filmJob=current.start().then(blob=>{
   if(current!==filmTransfer||filmKind!==key)return null;
   cacheHref=URL.createObjectURL(blob);stamp('video-prefetch-complete',{source:key,bytes:blob.size});
   return cacheHref;
 },err=>{
   if(current!==filmTransfer||filmKind!==key)return null;
   const s=current.state;stamp(s.phase==='paused'?'video-prefetch-paused':'video-prefetch-fallback',{source:key,message:String(err?.message||err),bytes:s.received,retained:s.retained});
   filmJob=null;pendingStart=false;started=false;filmHint(s);return null
 });
 return filmJob
}
function bindMovieJob(job,currentVideo,source){
 job.then(href=>{
  if(video!==currentVideo||selected.name!==source.name)return;
  const u=href||(!/^https?:$/.test(location.protocol)?urlFor(source):null);
  if(u&&!currentVideo.src){currentVideo.src=u;currentVideo.load();}
 });
}

function prime(){
 if(primeDone)return;primeDone=true;filmPrime();window.__decodedPrime().catch(e=>stamp("audio-preload-error",{message:String(e)}));
 // File URLs already use the OS page cache and support video range reads; never fetch file://.
 if(!/^https?:$/.test(location.protocol))return;
 const e=selected;
 // Resource hints only. They neither parse the scene nor create a GL context while the paper is moving.
 for(const file of ['scene-head.js','scene-mesh.js','scene-maps-1.js','scene-join.js','startup-assets.js','world-xiaojia-tablet-490aca73af84f9.js']){const link=document.createElement('link');link.rel='prefetch';link.as='script';link.fetchPriority='low';link.href=new URL('backend/'+file,root).href;document.head.append(link);}
 const pending=["/golden-canvas-home/assets-fast/scene-texture-1-47e03e560aae.webp", "/golden-canvas-home/assets-fast/scene-texture-2-79a9acc6fdd6.webp", "/golden-canvas-home/assets-fast/scene-texture-3-2e2581bea56f.webp", "/golden-canvas-home/assets-fast/scene-texture-4-6ed3938acf4b.webp", "/golden-canvas-home/assets-fast/scene-texture-5-63265bdd4c14.webp", "/golden-canvas-home/assets-fast/scene-texture-6-7c67662549b0.webp", "/golden-canvas-home/assets-fast/scene-texture-7-c9f09529667f.webp", "/golden-canvas-home/assets-fast/scene-texture-8-a561542792b1.webp", "/golden-canvas-home/assets-fast/scene-texture-9-fdb70c90fd84.webp", "/golden-canvas-home/assets-fast/scene-texture-10-6cc21010512a.webp", "/golden-canvas-home/assets-fast/scene-texture-11-db56800f9fb2.webp", "/golden-canvas-home/assets-fast/scene-texture-12-6e3fae58ae90.webp", "/golden-canvas-home/assets-fast/scene-texture-13-d58b84325dd9.webp", "/golden-canvas-home/assets-fast/scene-texture-14-e51cc977e620.webp", "/golden-canvas-home/assets-fast/scene-texture-15-6a2e93e7d46c.webp", "/golden-canvas-home/assets-fast/scene-texture-16-a6ee8d3e672a.webp", "/golden-canvas-home/assets-fast/scene-texture-17-b3b911467080.webp", "/golden-canvas-home/assets-fast/scene-texture-18-553fdfc62445.webp", "/golden-canvas-home/assets-fast/scene-texture-19-ceb7f79cfaa0.webp", "/golden-canvas-home/assets-fast/scene-texture-20-12f14a5996e6.webp", "/golden-canvas-home/assets-fast/scene-texture-21-2555878777ff.webp", "/golden-canvas-home/assets-fast/scene-texture-22-7714b8c6d2cf.webp", "/golden-canvas-home/assets-fast/scene-texture-23-85539acfccf4.webp", "/golden-canvas-home/assets-fast/scene-texture-24-c7f343ed79e3.webp", "/golden-canvas-home/assets-fast/scene-texture-25-9c8dd271afc0.webp", "/golden-canvas-home/assets-fast/scene-texture-26-c67030ddc549.webp", "/golden-canvas-home/assets-fast/scene-geometry-gzip-f2d39b611ec0.bin", "/golden-canvas-home/assets-fast/world-texture-1-c6b1a9261c43.webp", "/golden-canvas-home/assets-fast/world-texture-2-a21a8769d117.webp", "/golden-canvas-home/assets-fast/world-texture-3-1b78ef618eea.webp", "/golden-canvas-home/assets-fast/world-texture-4-06a69ab8cf06.webp", "/golden-canvas-home/assets-fast/world-texture-5-f62944a4556c.webp", "/golden-canvas-home/assets-fast/world-texture-6-8c0c11df1952.webp", "/golden-canvas-home/assets-fast/world-texture-7-4fb1fd4deedc.webp", "/golden-canvas-home/assets-fast/world-texture-8-0e4d95021fcd.webp", "/golden-canvas-home/assets-fast/world-texture-9-b02c8781aa18.webp", "/golden-canvas-home/assets-fast/world-texture-10-a48185542812.webp", "/golden-canvas-home/assets-fast/world-texture-11-c25bf92e1cf4.webp", "/golden-canvas-home/assets-fast/world-texture-12-f83676a7c744.webp", "/golden-canvas-home/assets-fast/world-texture-13-af636e4d3faf.webp", "/golden-canvas-home/assets-fast/world-texture-14-60a2cba7117c.webp", "/golden-canvas-home/assets-fast/world-texture-15-c380ccccf6e1.webp", "/golden-canvas-home/assets-fast/world-texture-16-63dfc2a2a7af.webp", "/golden-canvas-home/assets-fast/world-texture-17-76270b37b162.webp"];pending.unshift(...pending.splice(pending.findIndex(x=>x.includes("scene-geometry-gzip")),1));let cursor=0;async function cacheWorker(){while(cursor<pending.length&&!started){const url=pending[cursor++];try{const r=await fetch(url,{cache:'force-cache',priority:'low'});if(r.ok)await r.arrayBuffer()}catch{}}}void cacheWorker();
 warm();
}
function warm(){
 prime();
 const cur=pick();if(video&&cur.name===selected.name)return;if(video){video.pause();video.removeAttribute("src");video.load();video=null;}
 const job=filmPrime();
 video=document.createElement('video');video.id='nativeMovie';video.playsInline=true;video.muted=true;video.defaultMuted=true;video.controls=false;video.disablePictureInPicture=true;video.setAttribute('aria-hidden','true');video.setAttribute('webkit-playsinline','');video.preload='auto';video.className='decoded-cinema';
 video.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center;display:block;pointer-events:none;background:#f3eee0;transform:translateZ(0)';
 for (const e of ['loadedmetadata','loadeddata','canplay','waiting','stalled','playing','ended','error'])video.addEventListener(e,()=>stamp('video-'+e,{clock:video.currentTime,ready:video.readyState,source:selected.name,code:video.error?.code||0}));
 const lpCinemaTablet=(()=>{const u=navigator.userAgent||"",p=navigator.platform||"",tp=navigator.maxTouchPoints||0,isApple=/iPad/i.test(u)||((/Macintosh/i.test(u)||/Mac/i.test(p))&&tp>1),isAndroid=/(?:Android|Linux arm)/i.test(u+" "+p)&&tp>0,edge=Math.min(screen.width||innerWidth,screen.height||innerHeight);return isApple||isAndroid&&edge>=600})();const fit=()=>{video.style.objectFit=lpCinemaTablet?'contain':(innerWidth>=innerHeight)===(selected.w>=selected.h)?'cover':'contain'};
 fit();window.addEventListener('resize',fit,{passive:true});
 for(const e of ['ended','error'])video.addEventListener(e,()=>window.removeEventListener('resize',fit),{once:true});
 bindMovieJob(job,video,selected);
}
function fail(problem){
 if(failed)return;failed=true;stamp('error',{message:String(problem).slice(0,180)});
 if(!shell)return;
 const msg=document.createElement('button');msg.type='button';msg.textContent='重新打开画卷';msg.title=String(problem);msg.style.cssText='position:absolute;z-index:10;bottom:8%;left:50%;transform:translateX(-50%);font:14px serif;padding:9px 16px';msg.onclick=()=>location.reload();shell.append(msg);
}
function ready(){game=true;stamp('gate',{videoTime:video?.currentTime??null,ended:filmDone});reveal();}
window.addEventListener('decoded:world-ready',ready,{once:true});
window.addEventListener('decoded:world-error',e=>fail(e.detail?.error||'金秋场景未能加载'),{once:true});
window.addEventListener('linpan:world-error',ev=>fail(ev.detail?.message||'金秋场景未能加载'),{once:true});
function reveal(){
 if(!game||!filmDone||releasing||failed)return;releasing=true;
 stamp('dissolve',{time:video.currentTime});
 try{window.__decodedReveal()}catch(e){fail(e);return;}
 const ms=matchMedia('(prefers-reduced-motion: reduce)').matches?80:900;
 const anim=shell.animate([{opacity:1},{opacity:0}],{duration:ms,easing:'cubic-bezier(.22,.61,.36,1)',fill:'forwards'});
 anim.finished.then(()=>{shell.remove();window.__decodedFinish();video.pause();video.removeAttribute('src');video.load();if(cacheHref)URL.revokeObjectURL(cacheHref);stamp('released');},e=>fail(e));
}
function world(){
 if(backend||failed)return;backend=true;stamp('boot-world',{clock:video.currentTime});
 try{const p=window.__decodedFilmStart(video);if(p&&typeof p.catch==='function')p.catch(fail)}catch(e){fail(e)}
}
let earlyPress=null;
function catchBridge(e){
 if(earlyPress||shell||!e.isTrusted||e.button!==0||!e.isPrimary)return;
 earlyPress=e;stamp('bridge-input',{trusted:true,type:e.type});window.__decodedReserve(e);
}
function onPresented(now,frame){
 if(!started||presented||video.paused)return;presented=true;
 still?.remove();sound.hidden=false;stamp('first-presented',{mediaTime:frame?.mediaTime??video.currentTime,display:frame?.expectedDisplayTime??now,presentedFrames:frame?.presentedFrames});
 if(matchMedia('(prefers-reduced-motion: reduce)').matches && isFinite(video.duration)){video.currentTime=Math.max(0,video.duration-.05);}
 // Two display callbacks after visible first frame, not a blind multi-second timeout.
 if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(()=>world());else requestAnimationFrame(()=>world());
}
function start(e){
 if(!e?.isTrusted||failed)return;
 if(e.type==='pointerdown'&&(e.button!==0||!e.isPrimary))return;
 if(pendingStart){
   if(e.type==='pointerdown'&&performance.now()-acceptedAt>400){
    pendingStart=false;started=false;
    if(filmTransfer?.state.phase==='loading'){filmTransfer.pause('paused');button.firstElementChild.textContent='画卷已暂停 · 轻点继续';}
    else button.firstElementChild.textContent='轻点小屋';
    stamp('input-cancelled');
   }
   return;
 }
 if(started)return;
 started=true;pendingStart=true;acceptedAt=performance.now();window.__houseAcceptedAt=acceptedAt;
 stamp('input',{trusted:e.isTrusted,type:e.type,ready:video.readyState,fullBuffered:video.buffered.length?video.buffered.end(video.buffered.length-1):0});
 try{window.__decodedArm(e)}catch(err){fail(err);return;}
 const begin=href=>{
   if(!pendingStart||failed)return;
   if(href&&!video.src){video.src=href;video.load();}
   if(!video.src){pendingStart=false;started=false;filmHint();return;}
   pendingStart=false;button.remove();
   if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(onPresented);
   video.play().catch(err=>fail(err));
 };
 if(video.src){begin();return;}
 button.firstElementChild.textContent='画卷正在铺展…';stamp('video-prefetch-wait');
 const job=filmPrime(true);filmHint();
 job.then(href=>{if(pendingStart){stamp('video-prefetch-wait-end',{success:!!href});begin(href)}});
}

function mount(plate){
 warm();if(shell)return;
 shell=document.createElement('section');shell.id='lp-intro';shell.className='lp-intro-rendered decoded';shell.setAttribute('aria-label','手绘开场');shell.style.cssText='position:fixed;inset:0;z-index:2147483646;isolation:isolate;overflow:hidden;opacity:1;display:block;background:#f3eee0;touch-action:manipulation';
 still=plate;still.id='decodedReferencePlate';still.style.cssText+=';position:absolute;inset:0;z-index:1;pointer-events:none;opacity:1!important';
 button=document.createElement('button');button.id='nativeStart';button.type='button';button.setAttribute('aria-label','开始播放');button.style.cssText='position:absolute;inset:0;width:100%;height:100%;appearance:none;border:0;background:transparent;cursor:pointer;padding:0;z-index:3;color:#6e5f4c;touch-action:manipulation';
 const hint=document.createElement('span');hint.textContent='轻点小屋';hint.style.cssText='position:absolute;left:0;right:0;bottom:max(6.5%,env(safe-area-inset-bottom));pointer-events:none;font:13px/1.6 "Songti SC",SimSun,serif;letter-spacing:.22em;opacity:.76';button.append(hint);button.addEventListener('pointerdown',start);button.addEventListener('click',start);
 sound=document.createElement('button');sound.type='button';sound.className='stage-sound';sound.hidden=true;sound.textContent='静音';sound.style.cssText='z-index:3;position:absolute;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));border:1px solid #83634466;background:#f2e8d28c;color:#49301c;border-radius:24px;padding:7px 12px;font-size:12px';sound.onclick=()=>{mute=!mute;window.__decodedSetMuted?.(mute);sound.textContent=mute?'打开声音':'静音';};
 video.addEventListener('playing',()=>{window.__houseStartedAt??=performance.now();if(!video.requestVideoFrameCallback)requestAnimationFrame(t=>onPresented(t));});
 video.addEventListener('ended',()=>{filmDone=true;sound.hidden=true;stamp('film-end',{ready:game,time:video.currentTime});reveal();});
 video.addEventListener('error',()=>fail(video.error?.message||'本地影片打不开'));
 document.documentElement.classList.add('lp-intro-active');shell.append(video,plate,button,sound);document.body.append(shell);stamp('house-prompt',{ready:video.readyState,source:selected.name});if(video.error)fail(video.error.message);window.removeEventListener('pointerdown',catchBridge,true);if(earlyPress)start(earlyPress);
}
window.__decodedMoviePreload=filmPrime;
window.__decodedGiftPrime=prime;window.__decodedGiftWarm=()=>{warm();window.__decodedDataPrime().catch(()=>{});window.addEventListener('pointerdown',catchBridge,{capture:true,passive:true});};window.__decodedHouse=mount;
})();
