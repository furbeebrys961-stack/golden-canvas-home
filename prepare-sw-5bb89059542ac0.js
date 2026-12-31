'use strict';
importScripts('./prepare-core-dfa984b7f817ba.js');
const C=self.GoldPackCore,BASE=self.registration.scope,PROFILES={"landscape":{"version":"7406851d657e4c46dad22cacc751b9bd99d9837154d00a8d2beb63eb777f2838","entry":"play-5bf95a4498ad01.html","totalBytes":66954158,"count":70},"portrait":{"version":"7b1189f3809cbd7e870dbbe9f11504101616f955cdbab36683be5eac63c77d2c","entry":"play-b345bc65672882.html","totalBytes":53355096,"count":70}},TAG='gold-prepare-G-v1',META=TAG+'-meta-'+new URL(BASE).pathname,DATA=TAG+'-blocks-'+new URL(BASE).pathname;
const PROFILE_MANIFEST_SHA=Object.freeze({"landscape":"6b87cad78c3b4f4b275c9b1e24d62f83efe01f421061050d0a9d7e02ad707950","portrait":"9fc635a87c7d925236e5eae1d9fb40581d8e084ab195ebc688e5070cca4de00b"});
const key=s=>new URL('__gold-prepared__/'+s,BASE).href,blockKey=b=>key('block/'+b.sha256);const SHELL=TAG+'-shell-'+self.location.pathname;
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
const json=x=>new Response(JSON.stringify(x),{headers:{'Content-Type':'application/json'}});
const result=(text,status=503)=>new Response(text,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
let task=null,taskManifest=null,controller=null,candidate=null,selectionRevision=0,selectionTail=Promise.resolve(),clientChecks=new Map,details='',error='',current=new Map,hidden=false,ownerClient=null,autoResume=null,visibilitySerial=0,metrics=null,byVersion=new Map,optionalJobs=new Map;
function abortIf(s){if(s?.aborted)throw new DOMException('Paused','AbortError')}
async function readMeta(k){const r=await(await caches.open(META)).match(key(k));return r?await r.json():null}
async function writeMeta(k,v){await(await caches.open(META)).put(key(k),json(v))}
function installManifest(m,strict=false){C.validate(m,BASE);if(strict&&(PROFILES[m.profile]?.version!==m.version||PROFILES[m.profile]?.entry!==m.entry))throw Error('准备清单版本不匹配');m.byURL=new Map([...m.files,...m.optional].map(f=>[C.resolvePath(f.path,BASE),{f,optional:m.optional.includes(f)}]));byVersion.set(m.version,m);return m}
async function loadVersion(v){if(!/^[a-f0-9]{64}$/.test(v||''))return null;if(byVersion.has(v))return byVersion.get(v);let m=await readMeta('manifest/'+v);return m?installManifest(m):null}

// The profile manifest is trusted only after checking its original bytes against this worker build.
async function readInitialProfile(profile,mu){
 const expected=PROFILE_MANIFEST_SHA[profile];if(!expected)throw Error('未知画幅清单');
 let bytes=null;
 try{const hit=await(await caches.open(SHELL)).match(mu.href);if(hit&&hit.ok){const cached=await hit.arrayBuffer();if(await digest(cached)===expected)bytes=cached}}catch{}
 if(!bytes){const r=await fetch(mu,{cache:'no-store',credentials:'same-origin',redirect:'error'});
  if(!r.ok||r.url!==mu.href||r.redirected)throw Error('画幅清单请求失败');
  bytes=await r.arrayBuffer();if(await digest(bytes)!==expected)throw Error('画幅清单SHA不符')
 }
 const raw=JSON.parse(new TextDecoder().decode(bytes));if(raw.profile!==profile)throw Error('画幅清单不匹配');return raw
}

// Resolve, verify and persist an immutable manifest outside the selection mutex.
// A missing/corrupt shell may need one slow network fallback; unrelated jobs must still start/pause.
async function prepareSelection(profile){
 if(!['landscape','portrait'].includes(profile))throw Error('未知画幅');
 const v=PROFILES[profile].version;let m=await loadVersion(v);
 if(!m){
  const mu=new URL('prepare-manifest-'+profile+'.json',BASE),raw=await readInitialProfile(profile,mu);
  C.validate(raw,BASE);verifySnapshot(raw,profile,v);
  await writeMeta('manifest/'+v,raw);m=installManifest(raw,true)
 }
 return verifySnapshot(m,profile,v)
}
async function selected(){let v=candidate||(await readMeta('candidate'))?.version;return loadVersion(v)}
async function measure(m){let groups={},bytes=0,blocks=0,totalBlocks=0;if(!m)return{bytes,blocks,totalBlocks,groups,complete:false};const cache=await caches.open(DATA),keys=new Set((await cache.keys()).map(r=>r.url));for(const f of m.files){const g=groups[f.group]||(groups[f.group]={total:0,verified:0});g.total+=f.size;for(const b of f.blocks){totalBlocks++;if(keys.has(blockKey(b))){blocks++;bytes+=b.size;g.verified+=b.size}}}return{bytes,blocks,totalBlocks,groups,complete:blocks===totalBlocks}}
async function status(){const m=taskManifest||await selected();return statusFor(m)}
async function statusFor(m){let p=await measure(m),verified=!!m&&p.complete&&!!await readMeta('complete/'+m.version),profile=m?.profile||null,running=!!task&&taskManifest?.version===m?.version;return{running,error,detail:details,verifiedBytes:p.bytes,receivedBytes:running?[...current.values()].reduce((n,r)=>n+r.received,0):0,current:running?[...current.values()].map(r=>r.path).join(' | '):'',metrics,totalBytes:m?.totalBytes||0,verifiedBlocks:p.blocks,totalBlocks:p.totalBlocks,groups:p.groups,ready:verified&&!task,version:m?.version||null,activeProfile:profile,entry:m?.entry||null,workerTag:TAG}}
async function verifyBlock(cache,b){const r=await cache.match(blockKey(b));if(!r)return null;const bytes=await r.arrayBuffer();if(bytes.byteLength!==b.size||await digest(bytes)!==b.sha256){await cache.delete(blockKey(b));return null}return new Uint8Array(bytes)}
async function saveBlock(cache,b,bytes){if(bytes.byteLength!==b.size||await digest(bytes)!==b.sha256)throw Error('资源SHA校验不符，未保存');await cache.put(blockKey(b),new Response(bytes,{headers:{'Content-Type':'application/octet-stream','Content-Length':String(b.size)}}))}

// Exactly these local HTML leaves can have a provider's clean-URL alias.
// Never follow a Location header: retry only the equivalent constructed URL.
function canonicalHTMLURL(value){
 const u=new URL(value,BASE),b=new URL(BASE);
 if(u.origin!==b.origin||!u.pathname.startsWith(b.pathname))return null;
 const rel=u.pathname.slice(b.pathname.length);
 if(!/^(?:prepare|mobile|play-[a-f0-9]{14})(?:\.html)?$/.test(rel))return null;
 return new URL(rel.endsWith('.html')?rel:rel+'.html',BASE).href
}
async function fetchExact(value,options={}){
 const url=new URL(value,BASE),canonical=canonicalHTMLURL(url.href);
 if(!canonical)return fetch(url.href,{...options,redirect:'error'});
 let r=await fetch(url.href,{...options,redirect:'manual'});
 if(r.type==='opaqueredirect'||[301,302,303,307,308].includes(r.status)){
  const alt=new URL(url.href);
  alt.pathname=alt.pathname.endsWith('.html')?alt.pathname.slice(0,-5):alt.pathname+'.html';
  if(canonicalHTMLURL(alt.href)!==canonical||alt.search!==url.search)throw Error('Invalid HTML alias');
  r=await fetch(alt.href,{...options,redirect:'error'})
 }
 if(!r.url||canonicalHTMLURL(r.url)!==canonical||new URL(r.url).search!==url.search)throw Error('Unexpected HTML alias response');
 return r
}

// Only the two verified public sites and immutable SHA-addressed static chunks.
// Never follow an alternate redirect or accept opaque/non-CORS data.
const MIRROR_SCOPES=['https://furbeebrys961-stack.github.io/golden-canvas-home/','https://golden-canvas-home.pages.dev/golden-canvas-home/'];
function mirrorChunkURL(b){
 const index=MIRROR_SCOPES.indexOf(BASE);
 if(index<0||!b||!Number.isSafeInteger(b.size)||b.size<1||b.size>2097152||!(/^[a-f0-9]{64}$/).test(b.sha256||'')||b.chunk!=='prepare-chunks/'+b.sha256+'.bin')return null;
 return C.resolvePath(b.chunk,MIRROR_SCOPES[1-index])
}
async function networkRead(fn){
 try{return await fn()}catch(e){
  if(e?.name==='TypeError'||e?.name==='NetworkError'){const failure=Error(String(e?.message||e));failure.transport=true;throw failure}
  throw e
 }
}
async function controlled(url,signal,consume,tracked,headers=new Headers(),mirror=false){
 abortIf(signal);const ctl=new AbortController;let last=Date.now(),timed=false,limit=20000;
 const pause=()=>ctl.abort();signal?.addEventListener('abort',pause,{once:true});
 const tick=setInterval(()=>{if(Date.now()-last>limit){timed=true;ctl.abort()}},1000);
 const advance=n=>{last=Date.now();if(tracked)tracked.received=n};
 try{const r=await networkRead(()=>mirror?fetch(url,{signal:ctl.signal,headers,cache:'no-store',mode:'cors',credentials:'omit',redirect:'error'}):fetchExact(url,{signal:ctl.signal,headers,cache:'no-store',credentials:'same-origin'}));last=Date.now();if(mirror&&(r.type!=='cors'||r.status!==200||r.url!==url||r.redirected)){try{await r.body?.cancel()}catch{}throw Error('Alternate response not verified')};return await consume(r,ctl.signal,advance,()=>{limit=120000})}
 catch(e){ctl.abort();if(timed){const z=Error('20秒无下载进度，已保留校验分块；轻点继续');z.stall=true;throw z}throw e}
 finally{clearInterval(tick);signal?.removeEventListener('abort',pause)}
}
async function readExact(r,size,signal,advance,noStream){
 const out=new Uint8Array(size);let n=0;const reader=r.body?.getReader?.();
 if(!reader){noStream();const a=new Uint8Array(await networkRead(()=>r.arrayBuffer()));abortIf(signal);if(a.length!==size)throw Error('资源长度错误');advance(a.length);return a}
 try{while(true){abortIf(signal);const v=await networkRead(()=>reader.read());if(v.done)break;if(!v.value?.length)continue;if(n+v.value.length>size)throw Error('资源超过清单长度');out.set(v.value,n);n+=v.value.length;advance(n)}if(n!==size)throw Error('下载中断（'+n+'/'+size+'）');return out}finally{try{await reader.cancel()}catch{}}
}
async function consumeWhole(r,cache,f,signal,advance,noStream){
 const reader=r.body?.getReader?.();
 if(!reader){noStream();let bytes=new Uint8Array(await r.arrayBuffer());abortIf(signal);if(bytes.length!==f.size)throw Error('资源长度错误');for(const b of f.blocks){abortIf(signal);await saveBlock(cache,b,bytes.subarray(b.offset,b.offset+b.size))}advance(bytes.length);return}
 let i=0,w=0,n=0,buf=new Uint8Array(f.blocks[0].size);
 try{for(;;){abortIf(signal);const z=await reader.read();if(z.done)break;if(!z.value?.length)continue;n+=z.value.length;if(n>f.size)throw Error('资源超过清单长度');advance(n);let off=0;while(off<z.value.length){if(i>=f.blocks.length)throw Error('资源超出分块数');const b=f.blocks[i],len=Math.min(b.size-w,z.value.length-off);buf.set(z.value.subarray(off,off+len),w);off+=len;w+=len;if(w===b.size){abortIf(signal);await saveBlock(cache,b,buf);i++;w=0;if(i<f.blocks.length)buf=new Uint8Array(f.blocks[i].size)}}}if(n!==f.size||i!==f.blocks.length)throw Error('整文件下载中断')}finally{try{await reader.cancel()}catch{}}
}
async function getBlock(cache,f,i,signal,tracked,mirror=null){
 const b=f.blocks[i],headers=new Headers;if(mirror&&mirror!==mirrorChunkURL(b))throw Error('Unsafe alternate chunk');const url=mirror||C.resolvePath(b.chunk||f.path,BASE);let ranged=!b.chunk&&f.blocks.length>1;
 if(ranged)headers.set('Range','bytes='+b.offset+'-'+(b.offset+b.size-1));
 return controlled(url,signal,async(r,ss,advance,noStream)=>{
 if(ranged&&r.status===200){await consumeWhole(r,cache,f,ss,advance,noStream);return true}
 if(ranged){const m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('Content-Range')||'');if(r.status!==206||!m||+m[1]!==b.offset||+m[2]!==b.offset+b.size-1||+m[3]!==f.size)throw Error('区间响应不符：HTTP '+r.status)}
 else if(r.status!==200)throw Error('资源 HTTP '+r.status);
 await saveBlock(cache,b,await readExact(r,b.size,ss,advance,noStream));return false
 },tracked,headers,!!mirror)
}
async function verifyFile(cache,f,signal){let whole=new Uint8Array(f.size);for(const b of f.blocks){abortIf(signal);let bytes=await verifyBlock(cache,b);if(!bytes)throw Error('资源已缺失，继续准备即可：'+f.path);whole.set(bytes,b.offset)}if(await digest(whole)!==f.sha256)throw Error('完整文件SHA校验不符：'+f.path)}
async function downloadBlock(cache,f,i,signal,tracked){
 abortIf(signal);if(await verifyBlock(cache,f.blocks[i]))return false;
 if(tracked){tracked.path=f.path;tracked.received=0}
 let whole=false,mirrorTried=false,mirrorFailed=false;
 const alternate=tracked?mirrorChunkURL(f.blocks[i]):null;
 for(let a=0;a<2;a++){try{whole=await getBlock(cache,f,i,signal,tracked);break}catch(e){
  abortIf(signal);
  if(alternate&&!mirrorTried&&(e.stall||e.transport)){
   mirrorTried=true;if(tracked)tracked.received=0;
   try{whole=await getBlock(cache,f,i,signal,tracked,alternate);break}
   catch(backupError){abortIf(signal);mirrorFailed=true}
  }
  if(e.stall||a){if(mirrorFailed)throw Error(String(e?.message||e)+'；备用线路也不可用，请点继续');throw e}
  if(tracked)tracked.received=0;await new Promise(r=>setTimeout(r,600));abortIf(signal)
 }}
 return whole;
}
// Optional in-game objects keep their original serial, per-file semantics.
async function ensureFile(cache,f,signal,tracked){
 for(let i=0;i<f.blocks.length;i++){abortIf(signal);if(await downloadBlock(cache,f,i,signal,null))break}
 await verifyFile(cache,f,signal)
}
async function run(signal,m){
 if(!m)throw Error('请先选择画幅');
 const cache=await caches.open(DATA),local=new AbortController,inflight=new Map;
 const abort=()=>local.abort();signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
 let failure=null;const ss=local.signal;
 metrics={slots:2,networkMs:0,verifyMs:0,groupTimes:[],dedupJoins:0,started:Date.now(),completed:null};
 try{
 for(const group of ['core','movie','world',...new Set(m.files.map(f=>f.group).filter(g=>!['core','movie','world'].includes(g)))]){
  const files=m.files.filter(f=>f.group===group);if(!files.length)continue;
  const jobs=files.flatMap(f=>f.blocks.map((b,i)=>({f,i,b})));let next=0;
  const t=performance.now();details='正在准备 '+({core:'基础体验',movie:'画卷影片',world:'场景与声音'}[group]||'原始资源');
  const lane=async id=>{
   try{
    while(next<jobs.length){abortIf(ss);const {f,i,b}=jobs[next++];
     const existing=inflight.get(b.sha256);if(existing){metrics.dedupJoins++;await existing;continue}
     const tracked={path:f.path,received:0};current.set(id,tracked);
     const promise=downloadBlock(cache,f,i,ss,tracked);inflight.set(b.sha256,promise);
     try{await promise}finally{inflight.delete(b.sha256);current.delete(id)}
    }
   }catch(e){if(!failure)failure=e;local.abort();throw e}
  };
  await Promise.allSettled([lane(0),lane(1)]);if(failure)throw failure;abortIf(ss);
  const net=performance.now()-t;metrics.networkMs+=net;
  const v=performance.now();for(const f of files){abortIf(ss);await verifyFile(cache,f,ss)}
  const verify=performance.now()-v;metrics.verifyMs+=verify;metrics.groupTimes.push({group,networkMs:net,verifyMs:verify,blocks:jobs.length})
 }
 abortIf(ss);details='最终确认原始资源…';if(!(await measure(m)).complete)throw Error('必要资源不齐，不能开始');await writeMeta('complete/'+m.version,{time:Date.now()});metrics.completed=Date.now();details='必要资源全部校验，通过后可进入';
 }finally{signal.removeEventListener('abort',abort);current.clear()}
}
function start(m){if(task){if(taskManifest?.version!==m.version)throw Error('另一画幅正在准备');return task}taskManifest=m;controller=new AbortController;error='';details='正在检查已保存分块…';task=run(controller.signal,m).catch(e=>{if(e?.name==='AbortError'){details='已暂停，校验完成的资源会保留'}else{error=e?.name==='QuotaExceededError'?'设备网页存储不足，释放空间或更换系统浏览器后继续':String(e?.message||e);details='准备未结束，已校验部分保留'}}).finally(()=>{task=null;taskManifest=null;controller=null;current.clear()});return task}


// Only the short selection/claim decision is serialized; never hold this tail for a download.
function selectionAction(fn){const next=selectionTail.then(fn);selectionTail=next.then(()=>{},()=>{});return next}

async function requireControlledClient(clientId){
 if(typeof clientId!=='string'||!clientId||!(await self.clients.matchAll({type:'window',includeUncontrolled:false})).some(c=>c.id===clientId))throw Error('页面准备引擎已变化，请重新打开准备页')
}
async function commitSelection(m){await writeMeta('candidate',{version:m.version});if(candidate!==m.version)selectionRevision++;candidate=m.version}
function rememberCheck(clientId,m){if(typeof clientId!=='string'||!clientId)return;
 clientChecks.delete(clientId);clientChecks.set(clientId,{profile:m.profile,version:m.version});
 if(clientChecks.size>64)clientChecks.delete(clientChecks.keys().next().value)
}
function requestedStart(msg,clientId){
 const explicit=['expectedProfile','expectedVersion','operationGeneration'].some(k=>Object.prototype.hasOwnProperty.call(msg,k));
 let profile,version,operationGeneration=null;
 if(explicit){profile=msg.expectedProfile;version=msg.expectedVersion;operationGeneration=msg.operationGeneration;
  if(!Number.isSafeInteger(operationGeneration)||operationGeneration<1)throw Error('准备请求无效，请重新检查准备页')
 }else{const known=clientChecks.get(clientId);if(!known)throw Error('本页面尚未确认画幅，请重新打开准备页或重新选择画幅');({profile,version}=known)}
 const spec=['landscape','portrait'].includes(profile)?PROFILES[profile]:null;
 if(!spec||version!==spec.version)throw Error('画幅或资源版本不匹配，请重新检查准备页');return {profile,version,operationGeneration}
}
async function startRequested(msg,clientId){
 const req=requestedStart(msg,clientId),p=req.profile,v=req.version;let m,work;
 if(task){
  if(!taskManifest||taskManifest.profile!==p||taskManifest.version!==v)throw Error('另一画幅正在准备，请先暂停或完成后再切换');
  m=verifySnapshot(taskManifest,p,v);work=task;await requireControlledClient(clientId)
 }else{
  m=verifySnapshot(await loadVersion(v),p,v);await requireControlledClient(clientId);
  // The immutable manifest above, not a later selected(), owns this run.
  await commitSelection(m);
  if(hidden)hidden=false;ownerClient=clientId;autoResume=null;work=start(m)
 }
 rememberCheck(clientId,m);const receipt=await statusFor(m);
 return {work,receipt:{...receipt,startedProfile:m.profile,startedVersion:m.version,operationGeneration:req.operationGeneration}}
}
// The requested orientation must identify a current, built-in immutable profile.
// A legacy caller has no such token: use its selected snapshot, but fail closed on a concurrent switch.
function verifySnapshot(m,profile,version){
 const spec=['landscape','portrait'].includes(profile)?PROFILES[profile]:null;
 if(!spec||version!==spec.version||!m||m.profile!==profile||m.version!==version||m.entry!==spec.entry||m.totalBytes!==spec.totalBytes||m.files.length!==spec.count)throw Error('画幅或资源版本已变化，请重新检查准备页');
 return m
}
async function verifyRequested(msg){
 if(task)throw Error('请等待下载结束');
 const explicit=['expectedProfile','expectedVersion','operationGeneration'].some(k=>Object.prototype.hasOwnProperty.call(msg,k)),revision=selectionRevision;
 let profile,version,m,operationGeneration=null;
 if(explicit){
  profile=msg.expectedProfile;version=msg.expectedVersion;operationGeneration=msg.operationGeneration;
  const spec=['landscape','portrait'].includes(profile)?PROFILES[profile]:null;
  if(!spec||version!==spec.version||!Number.isSafeInteger(operationGeneration)||operationGeneration<1)throw Error('画幅校验请求无效，请重新打开准备页');
  m=await loadVersion(spec.version)
 }else{m=await selected();profile=m?.profile;version=m?.version}
 const current=()=>{if(task)throw Error('请等待下载结束');if(!explicit&&selectionRevision!==revision)throw Error('其他页面已切换画幅，请重新检查准备页');verifySnapshot(m,profile,version)};
 current();
 const cache=await caches.open(DATA),verifiedAt=performance.now();for(const f of m.files){await verifyFile(cache,f,null)}if(metrics)metrics.enterVerifyMs=performance.now()-verifiedAt;
 const p=await measure(m);if(!p.complete||p.bytes!==m.totalBytes||p.blocks!==p.totalBlocks||p.totalBlocks<=0)throw Error('准备不完整');
 current();await writeMeta('complete/'+m.version,{time:Date.now()});current();
 // Never read global selected()/status() for this receipt. Its bytes and fields are the verified snapshot.
 return{running:false,error:'',detail:'必要资源已重新完整校验',verifiedBytes:p.bytes,receivedBytes:0,current:'',totalBytes:m.totalBytes,verifiedBlocks:p.blocks,totalBlocks:p.totalBlocks,groups:p.groups,ready:true,version:m.version,activeProfile:m.profile,entry:m.entry,workerTag:TAG,verifiedProfile:m.profile,verifiedVersion:m.version,operationGeneration}
}
async function installShell(){
 const r=await fetch(new URL("prepare-shell-xiaojia-tablet-TabletXiaojiaIpadNative.json",BASE),{cache:"no-store",credentials:"same-origin",redirect:"error"});
 if(!r.ok)throw Error("准备入口清单 HTTP "+r.status);
 const m=await r.json(),me=new URL(self.location.href).pathname.split("/").pop();
 if(m.worker!==me||!Array.isArray(m.files)||m.files.length!==9)throw Error("准备入口版本错配");

 const leaves=new Map([["mobile.html", "text/html; charset=utf-8"], ["home.webmanifest", "application/manifest+json"], ["icon-180.png", "image/png"], ["icon-192.png", "image/png"], ["icon-512.png", "image/png"],["prepare.html","text/html; charset=utf-8"],["prepare-core-dfa984b7f817ba.js","application/javascript"],["prepare-manifest-landscape.json","application/json"],["prepare-manifest-portrait.json","application/json"]]),seen=new Set;
 // Validate the entire table before fetching any shell resource. No duplicate or substitute leaf.
 for(const f of m.files){
  if(!f||!leaves.has(f.path)||seen.has(f.path)||f.mime!==leaves.get(f.path)||!Number.isSafeInteger(f.size)||f.size<=0||f.size>1000000||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error("准备入口清单不安全");
  const p=/^prepare-manifest-(landscape|portrait)\.json$/.exec(f.path);if(p&&f.sha256!==PROFILE_MANIFEST_SHA[p[1]])throw Error("画幅清单版本不符");seen.add(f.path)
 }
 if(seen.size!==leaves.size)throw Error("准备入口清单缺失");
 const cache=await caches.open(SHELL);
 const fetchOne=async f=>{
  const u=C.resolvePath(f.path,BASE),r=await fetchExact(u,{cache:"no-store",credentials:"same-origin"});
  if(!r.ok)throw Error("准备入口 HTTP "+r.status);const b=await r.arrayBuffer();
  if(b.byteLength!==f.size||await digest(b)!==f.sha256)throw Error("准备入口SHA不符");
  const headers={"Content-Type":f.mime,"Content-Length":String(b.byteLength),"Cache-Control":"no-store"};
  if(f.path==="prepare.html")headers["X-Gold-Shell-SHA"]=f.sha256;
  await cache.put(u,new Response(b,{headers}))
 };
 // At most two small shell requests at once; finish each group even when one fails.
 for(let i=0;i<m.files.length;i+=2){const group=await Promise.allSettled(m.files.slice(i,i+2).map(fetchOne)),bad=group.find(x=>x.status==="rejected");if(bad)throw bad.reason}
 await self.skipWaiting()
}
async function shellRoute(req){
 const url=new URL(req.url),canonical=canonicalHTMLURL(url.href)||new URL(url.pathname,url.origin).href,cache=await caches.open(SHELL);
 // Legacy icon/opened link: take the fresh canonical route, including offline fallback.
 if(canonical===new URL("mobile.html",BASE).href && req.mode==="navigate"){
  const dst=new URL("prepare",BASE);dst.search=url.search;return Response.redirect(dst.href,302)
 }
 if(canonical===new URL("prepare.html",BASE).href){
  // Only the uniquely versioned current prepare document can bypass a slow origin.
  // SHA metadata was recorded after exact byte verification in this worker's shell cache.
  const v=url.searchParams.get("v");
  if(req.method==="GET"&&v&&url.search==="?v="+v&&/^(?:[a-f0-9]{8}|[a-f0-9]{64})$/.test(v)){
   const saved=await cache.match(canonical),sig=saved?.headers.get("X-Gold-Shell-SHA");
   if(saved&&/^[a-f0-9]{64}$/.test(sig||"")&&(v===sig||(v.length===8&&v===sig.slice(0,8))))return saved
  }
  const ctl=new AbortController,tm=setTimeout(()=>ctl.abort(),2500);
  try{let r=await fetchExact(req.url,{signal:ctl.signal,method:req.method,cache:"no-store",credentials:"same-origin"});if(r.ok)return r;throw Error("入口HTTP "+r.status)}catch(e){const saved=await cache.match(canonical);if(saved)return saved;throw e}finally{clearTimeout(tm)}
 }
 const hit=await cache.match(canonical);return hit||fetch(req)
}
self.addEventListener("install",e=>e.waitUntil(installShell()));self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener('message',e=>{const port=e.ports[0],msg=e.data||{},clientId=e.source?.id,reply=v=>port?.postMessage(v);e.waitUntil((async()=>{try{
 if(msg.type==='PROBE'){const c=await caches.open(META),k=key('probe-write');await c.put(k,new Response('ok'));if((await(await c.match(k)).text())!=='ok')throw Error('网页存储无法确认');await c.delete(k)}
 else if(msg.type==='CHECK'){if(task)throw Error('请先暂停');const m=await prepareSelection(msg.profile);const snapshot=await selectionAction(async()=>{if(task)throw Error('请先暂停');await requireControlledClient(clientId);if(task)throw Error('请先暂停');verifySnapshot(m,msg.profile,PROFILES[msg.profile].version);await commitSelection(m);autoResume=null;error='';const s=await statusFor(m);rememberCheck(clientId,m);return s});reply({ok:true,...snapshot});return}
 else if(msg.type==='START'){const accepted=await selectionAction(()=>startRequested(msg,clientId));reply({ok:true,...accepted.receipt});await accepted.work;return}
 else if(msg.type==='PAUSE'){const stopped=await selectionAction(()=>{autoResume=null;visibilitySerial++;controller?.abort();return {work:task}});if(stopped.work)await stopped.work}
 else if(msg.type==='VISIBILITY'){
  const ticket=await selectionAction(()=>{
   if(clientId!==ownerClient)return null;
   const serial=++visibilitySerial;
   hidden=!!msg.hidden;
   if(hidden&&task){autoResume={clientId,version:taskManifest.version};controller?.abort();return {serial,work:task,hide:true}}
   return {serial,work:autoResume?task:null,hide:hidden};
  });
  if(ticket?.work)await ticket.work;
  if(ticket&&!ticket.hide){
   let resumed=null;
   await selectionAction(async()=>{
    if(ticket.serial!==visibilitySerial||hidden||task||autoResume?.clientId!==clientId)return;
    const m=await selected();if(!m||m.version!==autoResume.version){autoResume=null;return}
    await requireControlledClient(clientId);if(ticket.serial!==visibilitySerial)return;
    autoResume=null;resumed=start(m)
   });
   if(resumed){reply({ok:true,...await status()});await resumed;return}
  }
 }
 else if(msg.type==='VERIFY'){const verified=await verifyRequested(msg);error='';reply({ok:true,...verified});return}
 else if(msg.type!=='STATUS')throw Error('未知准备操作');
 reply({ok:true,...await status()})
 }catch(e){const message=String(e?.message||e);if(msg.type==='VERIFY'||msg.type==='START'){reply({ok:false,ready:false,message,error:message});return}reply({ok:false,message,error:message,...await status().catch(()=>({}))})}})())});
async function serve(request,m,f){const headers=new Headers({'Content-Type':f.mime,'Content-Length':String(f.size),'Accept-Ranges':'bytes','Cache-Control':'no-store','X-Gold-Pack':m.version,'X-Gold-Prepare':TAG});let start=0,end=f.size-1,code=200,range=request.headers.get('Range');if(range&&request.method==='GET'){const r=C.parseRange(range,f.size);if(!r){headers.set('Content-Range','bytes */'+f.size);headers.set('Content-Length','0');return new Response(null,{status:416,headers})}({start,end}=r);code=206;headers.set('Content-Range','bytes '+start+'-'+end+'/'+f.size);headers.set('Content-Length',String(end-start+1))}
 if(request.method==='HEAD')return new Response(null,{status:code,headers});
 const cache=await caches.open(DATA),slices=C.overlaps(f,start,end);for(const s of slices)if(!await cache.match(blockKey(f.blocks[s.index])))return result('已准备资源缺失，请返回准备页继续');
 let i=0;const stream=new ReadableStream({async pull(ctrl){try{if(i>=slices.length){ctrl.close();return}let s=slices[i++],r=await cache.match(blockKey(f.blocks[s.index]));if(!r)throw Error('缓存块缺失');const a=new Uint8Array(await r.arrayBuffer());ctrl.enqueue(a.subarray(s.offset,s.offset+s.size))}catch(e){ctrl.error(e)}}});
 return new Response(stream,{status:code,headers})}
function repair(profile){const u=new URL('prepare',BASE);u.searchParams.set('repair',profile||'landscape');return Response.redirect(u.href,302)}
async function route(e){const req=e.request,u=new URL(req.url),canonical=canonicalHTMLURL(u.href)||new URL(u.pathname,u.origin).href;let version=C.pin(req.url);if(!version&&e.clientId){const client=await self.clients.get(e.clientId);if(client)version=C.pin(client.url)}
 // Unpinned normal F pages pass through to the network unchanged.
 if(!version)return fetch(req);
 const m=await loadVersion(version);if(!m){if(req.mode==='navigate')return repair();return result('准备版本不存在')}
 if(req.mode==='navigate'&&(canonical!==C.resolvePath(m.entry,BASE)||!(await measure(m)).complete||!await readMeta('complete/'+m.version)))return repair(m.profile);
 const item=m.byURL.get(canonical);if(!item)return result('该资源不在已准备版本的允许列表',404);
 if(item.optional){let p=optionalJobs.get(item.f.sha256);if(!p){p=(async()=>{await ensureFile(await caches.open(DATA),item.f,null,false)})().finally(()=>optionalJobs.delete(item.f.sha256));optionalJobs.set(item.f.sha256,p)}await p}
 return serve(req,m,item.f)}
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==new URL(BASE).origin||!u.href.startsWith(BASE)||!['GET','HEAD'].includes(e.request.method))return;
 if(u.pathname===new URL('__gold-prepared__/probe',BASE).pathname){e.respondWith(new Response(TAG,{headers:{'X-Gold-Prepare':TAG,'Cache-Control':'no-store'}}));return}
 // Explicitly skip unpinned navigations. For subresources, client ID lookup is required to recognize pinned pages.
 const rel=u.pathname.slice(new URL(BASE).pathname.length);
 if(!C.pin(e.request.url)&&/^(?:mobile(?:\.html)?|home\.webmanifest|icon-(?:180|192|512)\.png|prepare(?:\.html)?|prepare-(?:ui-[a-f0-9]{14}\.js|core-[a-f0-9]{14}\.js|manifest-(?:landscape|portrait)\.json))$/.test(rel)){e.respondWith(shellRoute(e.request).catch(err=>result("准备入口读取失败："+String(err?.message||err))));return}
 if(e.request.mode==='navigate'&&!C.pin(e.request.url))return;
 e.respondWith(route(e).catch(err=>result('资源读取失败：'+String(err?.message||err))))});
