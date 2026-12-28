(function(){
'use strict';
const PROFILES={"landscape":{"version":"dfd9acc55fe9704721feff9fcb5c5c761e692c1c2b80bcc0ff0115d48c9dc446","entry":"play-c579a9218917f7.html","totalBytes":65520225,"count":69},"portrait":{"version":"53223d80e4d1c6d04d4eaa7db606c0d65e20f0fd26734717f7b20f32a807802e","entry":"play-39c30aee8ad3f7.html","totalBytes":51921163,"count":69}},SHELL='prepare-sw-8e363bdb9d7f67.js',tag='gold-prepare-G-v1',$=id=>document.getElementById(id),start=$('prepare-start'),pause=$('prepare-pause'),play=$('prepare-play'),select=$('prepare-profile'),bar=$('prepare-bar'),status=$('prepare-status'),copy=$('prepare-copy'),group=$('prepare-groups'),direct=$('prepare-direct');
let state=null,reg=null,busy=false,ready=false,profile=innerWidth>=innerHeight?'landscape':'portrait',checked=0,diagnosis={};
const mb=n=>(n/1000000).toFixed(2)+' MB';
const notice=s=>status.textContent=s;
const timeout=(p,ms,msg)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(Error(msg)),ms))]);
function rpc(type,payload={},ms=25000){const sw=navigator.serviceWorker.controller;if(!sw)return Promise.reject(Error('网页准备引擎未控制此页'));return new Promise((yes,no)=>{let c=new MessageChannel,tm=setTimeout(()=>{c.port1.close();no(Error('准备引擎等待超时'))},ms);c.port1.onmessage=e=>{clearTimeout(tm);c.port1.close();if(e.data?.ok)yes(e.data);else no(Error(e.data?.message||e.data?.error||'准备操作失败'))};sw.postMessage({type,...payload},[c.port2])})}
function paint(s){state=s;ready=s.ready&&!s.running&&s.activeProfile===profile;const total=s.totalBytes||PROFILES[profile].totalBytes,verified=s.verifiedBytes||0,ratio=total?Math.min(100,verified/total*100):0;bar.value=ratio;$('prepare-count').textContent=mb(verified)+' / '+mb(total)+' · '+ratio.toFixed(1)+'%';group.textContent=Object.entries(s.groups||{}).map(([k,v])=>({core:'礼盒与信纸',movie:'画卷影片',world:'庭院与声音'}[k]||k)+' '+mb(v.verified)+' / '+mb(v.total)).join('　');
 const current=s.current?(' · 当前分段已接收 '+mb(s.receivedBytes||0)):'';
 notice(s.error?'未准备完成：'+s.error:ready?'原始必要资源已经校验，可进入礼盒。':s.running?(s.detail||'正在准备')+current:(s.detail||'轻点开始，已校验部分会自动保留'));
 start.disabled=!!s.running;start.textContent=verified?'继续准备':'开始准备';pause.hidden=!s.running;play.hidden=!ready;select.disabled=!!s.running}
async function change(){if(busy)return;busy=true;try{profile=select.value;paint(await rpc('CHECK',{profile}));checked++}catch(e){notice(e.message+'；直接原版入口仍可使用。')}finally{busy=false}}
async function poll(){if(busy||!reg)return;busy=true;try{paint(await rpc('STATUS'))}catch(e){notice(e.message+'；可重新进入准备页查看已保存部分')}finally{busy=false}}
async function verifyAndPlay(){if(busy||!ready)return;if((profile==='landscape')!==(innerWidth>=innerHeight)){notice(profile==='landscape'?'请先横屏，再轻点进入礼盒。':'请先竖屏，再轻点进入礼盒。');return}busy=true;play.disabled=true;notice('正在确认所有本地资源，稍候…');try{let s=await rpc('VERIFY',{},180000);if(!s.ready)throw Error('存在未完成资源');let u=new URL(s.entry,location.href);u.searchParams.set('__goldPack',s.version);u.searchParams.set('frame',profile);location.href=u.href}catch(e){notice(e.message+'；请继续准备。');play.disabled=false;await poll()}finally{busy=false}}
start.onclick=async()=>{if(busy)return;busy=true;try{if(!checked){paint(await rpc('CHECK',{profile}));checked++}paint(await rpc('START'))}catch(e){notice(e.message)}finally{busy=false}};
pause.onclick=async()=>{if(busy)return;busy=true;try{paint(await rpc('PAUSE'))}catch(e){notice(e.message)}finally{busy=false}};
play.onclick=verifyAndPlay;select.onchange=change;select.value=profile;
copy.onclick=async()=>{let report=JSON.stringify({kind:'page-prepare-local-only',url:location.origin+location.pathname,ua:navigator.userAgent,viewport:[innerWidth,innerHeight,devicePixelRatio],profile,capabilities:diagnosis,state,storage:await navigator.storage?.estimate?.().catch(()=>null)},null,2);try{await navigator.clipboard.writeText(report);copy.textContent='已复制'}catch{let t=$('prepare-report');t.hidden=false;t.value=report;t.focus();t.select()}};
function webpProbe(){return timeout(new Promise(r=>{let im=new Image;im.onload=()=>r(im.width===1);im.onerror=()=>r(false);im.src='data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA4AAAAvAAAAAAcQEf0PRET/Aw=='}),2200,'WebP能力检查超时')}
function gpuProbe(){try{let c=document.createElement('canvas');c.width=c.height=1;let g=c.getContext('webgl2');let ok=!!g&&!g.isContextLost();if(g)g.getExtension('WEBGL_lose_context')?.loseContext();return ok}catch{return false}}
(async()=>{start.disabled=true;play.hidden=true;diagnosis={secure:window.isSecureContext,sw:'serviceWorker'in navigator,cache:'caches'in window,sha:typeof crypto?.subtle?.digest==='function',webgl2:gpuProbe(),weakref:typeof WeakRef==='function',finalization:typeof FinalizationRegistry==='function',webp:await webpProbe().catch(()=>false)};
 if(!diagnosis.webgl2||!diagnosis.weakref||!diagnosis.finalization||!diagnosis.webp){notice('当前浏览器缺少原画3D运行能力。请用系统 Safari / Chrome 打开此链接后准备；保留原画，不提供假礼盒。');start.disabled=true;return}
 if(!diagnosis.secure||!diagnosis.sw||!diagnosis.cache||!diagnosis.sha){notice('当前浏览器不能可靠保存并校验网页资源。请用系统 Safari / Chrome 打开；不会要求安装应用。');return}
 try{
  if(navigator.serviceWorker.controller&&/\/pack-sw\.js(?:\?|$)/.test(navigator.serviceWorker.controller.scriptURL))throw Error('此站还在使用旧离线包，请使用新的准备网址');const expectedWorker=new URL(SHELL,location.href).href,previous=await navigator.serviceWorker.getRegistration('./');reg=previous?.active?.scriptURL===expectedWorker?previous:await timeout(navigator.serviceWorker.register('./'+SHELL,{scope:'./',updateViaCache:'none'}),15000,'准备引擎启动超时');
  await timeout(navigator.serviceWorker.ready,15000,'准备引擎未激活');
  const correct=()=>navigator.serviceWorker.controller&&navigator.serviceWorker.controller.scriptURL.endsWith('/'+SHELL); if(!correct())await timeout(new Promise(r=>{let fn=()=>{if(correct()){navigator.serviceWorker.removeEventListener('controllerchange',fn);r()}};navigator.serviceWorker.addEventListener('controllerchange',fn);fn()}),15000,'准备引擎未控制此页');
  const probe=await timeout(fetch(new URL('__gold-prepared__/probe',location.href),{cache:'no-store'}),5000,'本地缓存通道未收到回应');if(!probe.ok||await probe.text()!==tag)throw Error('本地准备通道验证失败');
  await rpc('PROBE');
  let s=await rpc('STATUS');if(s.running&&s.activeProfile){profile=s.activeProfile;select.value=profile;paint(s);checked++}else{paint(await rpc('CHECK',{profile}));checked++}
  setInterval(poll,900);window.addEventListener('online',poll);document.addEventListener('visibilitychange',()=>rpc('VISIBILITY',{hidden:document.hidden}).then(paint).catch(()=>{}));
 }catch(e){diagnosis.initialError=e.message;notice(e.message+'。当前内置浏览器可切换系统浏览器；也可直接打开原版联网体验。');start.disabled=true}
})().catch(e=>{diagnosis.initialError=String(e);notice('无法启动网页内准备。请打开系统浏览器。')});
})();