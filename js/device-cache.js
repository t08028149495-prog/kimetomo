/* 端末に覚えておく（Supabase への問い合わせを減らす。推奨：iPhone 12・Pixel 5 以降）
   - 名前とアイコンの保存場所（3 時間）、メンバー一覧・管理人の印・DM の最新など（それぞれの場所で時間を決める）
   - 保存のキーは「km-c-」で始める。ログアウトしたら全部消す（app.js の sync / dm.html の checkSession）
   - 端末に保存できない（プライベートモードなど）ときは、今まで通り毎回 Supabase から読むだけ */
(()=>{
 const P='km-c-';
 const photoStores=new Map();
 let photoOwner=null,photoGeneration=0;
 const AVATARS='kimetomo-profile-avatars';
 const avatarCache=new Map(), avatarTargets=new WeakMap();
 let avatarOwner=null;
 const avatarThumbPath=path=>path+'.small.webp';
 // 再生中のシークは端末内で行う。非公開の動画は直近の1本だけ、メモリに置く。
 let recentVideo=null;
 function clearVideo(){
  if(!recentVideo)return;
  clearTimeout(recentVideo.timer);
  recentVideo.controller.abort();
  recentVideo=null;
 }
 async function videoBlob(api,uid,path,limit){
  if(!uid||!path)throw Error('video');
  if(recentVideo?.uid===uid&&recentVideo.path===path)return recentVideo.promise;
  clearVideo();
  const entry={uid,path,controller:new AbortController()};
  recentVideo=entry;
  entry.promise=(async()=>{
   const {data,error}=await api.storage.from('kimetomo-post-videos').download(
    path,{},{cache:'no-store',signal:entry.controller.signal}
   );
   if(error||!data?.size||data.size>limit||recentVideo!==entry)throw Error('video');
   entry.timer=setTimeout(()=>{if(recentVideo===entry)clearVideo()},5*60000);
   return data;
  })();
  try{return await entry.promise}
  catch(error){
   if(recentVideo===entry)clearVideo();
   throw error;
  }
 }
 function removeAvatar(key,entry){
  avatarCache.delete(key);
  clearTimeout(entry.timer);
  if(entry.url)URL.revokeObjectURL(entry.url);
 }
 function clearAvatars(){
  for(const [key,entry] of avatarCache)removeAvatar(key,entry);
  avatarOwner=null;
 }
 // 非公開の写真はページのメモリだけに置き、表示し直すときに再利用する。
 async function avatarUrl(api,uid,path,{original=false,auto=false}={}){
  if(!uid||!path)return null;
  if(avatarOwner!==uid){clearAvatars();avatarOwner=uid}
  const key=original?path:avatarThumbPath(path);
  const saved=avatarCache.get(key);
  if(saved){
   avatarCache.delete(key);avatarCache.set(key,saved);
   return saved.promise;
  }
  const entry={};
  entry.promise=(async()=>{
   try{
    const bucket=api.storage.from(AVATARS);
    const options={cache:'no-store'};
    let {data,error}=await bucket.download(key,{},options);
    if(!original&&error&&['404','NoSuchKey'].includes(String(error.statusCode||error.status))){
     ({data,error}=await bucket.download(path,{},options));
    }
    if(avatarCache.get(key)!==entry)return null;
    if(error||!data?.size){removeAvatar(key,entry);return null}
    entry.url=URL.createObjectURL(data);
    let minutes=auto?30:15;
    if(original)minutes=5;
    entry.timer=setTimeout(()=>removeAvatar(key,entry),minutes*60000);
    return entry.url;
   }catch{
    if(avatarCache.get(key)===entry)removeAvatar(key,entry);
    return null;
   }
  })();
  avatarCache.set(key,entry);
  if(avatarCache.size>192){
   const [key,old]=avatarCache.entries().next().value;
   removeAvatar(key,old);
  }
  return entry.promise;
 }
 const avatarSelector='img[data-km-avatar]';
 const avatarModeKey='avatar-savings-v3';
 let avatarMode={mode:'normal',until:0,pending:null};
 async function getAvatarMode(api){
  if(avatarMode.pending)return avatarMode.pending;
  if(Date.now()<avatarMode.until)return avatarMode.mode;
  // 節約設定だけは端末に5分覚え、DMへの画面移動でも再利用する。
  const saved=get(avatarModeKey,5*60000);
  if(saved&&saved.until>Date.now()){
   avatarMode.mode=saved.mode;avatarMode.until=saved.until;
   return saved.mode;
  }
  avatarMode.pending=(async()=>{
   try{
    const keys=['avatar_egress_savings','avatar_egress_force'];
    const {data,error}=await api.from('kimetomo_app_settings').select('key,value').in('key',keys);
    if(error)throw error;
    const enabled=new Set((data||[]).filter(row=>row.value==='true').map(row=>row.key));
    if(enabled.has('avatar_egress_force'))avatarMode.mode='forced';
    else if(enabled.has('avatar_egress_savings'))avatarMode.mode='auto';
    else avatarMode.mode='normal';
    avatarMode.until=Date.now()+5*60000;
    set(avatarModeKey,{mode:avatarMode.mode,until:avatarMode.until});
   }catch{
    avatarMode.until=Date.now()+60000;
   }
   return avatarMode.mode;
  })();
  try{return await avatarMode.pending}
  finally{avatarMode.pending=null}
 }
 async function loadAvatar(img){
  const target=avatarTargets.get(img);
  if(!target||!img.isConnected||document.hidden)return;
  const {api,owner,path,fallback,profile}=target,uid=owner();
  if(!uid||uid!==target.uid)return;
  avatarTargets.delete(img);
  delete img.dataset.kmAvatar;
  avatarObserver?.unobserve(img);
  const mode=profile?'normal':await getAvatarMode(api);
  if(!img.isConnected||owner()!==uid)return;
  if(mode==='forced'){fallback();return}
  // 自動節約中も縮小画像を表示し、同じ画面内での再取得を減らす。
  const url=await avatarUrl(api,uid,path,{auto:mode==='auto'});
  if(!img.isConnected||owner()!==uid)return;
  if(!url){fallback();return}
  img.onerror=fallback;
  img.src=url;
 }
 const avatarObserver=typeof IntersectionObserver==='function'
  ?new IntersectionObserver(entries=>{
   for(const entry of entries)if(entry.isIntersecting)loadAvatar(entry.target);
  },{rootMargin:'120px'}):null;
 function visitAvatars(node,visit){
  if(node.matches?.(avatarSelector))visit(node);
  node.querySelectorAll?.(avatarSelector).forEach(visit);
 }
 const watchAvatar=img=>{if(avatarObserver)avatarObserver.observe(img);else loadAvatar(img)};
 new MutationObserver(records=>{
  for(const record of records){
   for(const node of record.removedNodes)visitAvatars(node,img=>{if(!img.isConnected)avatarObserver?.unobserve(img)});
   for(const node of record.addedNodes)visitAvatars(node,img=>{if(img.isConnected)watchAvatar(img)});
  }
 }).observe(document.documentElement,{childList:true,subtree:true});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)return;
  document.querySelectorAll(avatarSelector).forEach(img=>{
   avatarObserver?.unobserve(img);
   watchAvatar(img);
  });
 });
 function paintAvatar(img,api,owner,path,fallback,{profile=false}={}){
  const uid=owner();
  if(!api||!uid||!path)return;
  avatarTargets.set(img,{api,uid,owner,path,fallback,profile});
  img.dataset.kmAvatar='';
  if(img.isConnected)watchAvatar(img);
 }
 const removeSavedPhotoUrls=()=>{
  try{
   localStorage.removeItem('km-avatar-urls-v1');
   localStorage.removeItem('km-post-img-urls-v1');
  }catch{}
 };
 removeSavedPhotoUrls();
 const clearPhotos=()=>{
  clearVideo();
  photoStores.clear();photoOwner=null;photoGeneration++;
  clearAvatars();
  removeSavedPhotoUrls();
  window.caches?.delete('km-img-v1').catch(error=>console.warn('写真キャッシュの削除:',error));
 };
 async function photoUrls(api,uid,bucket,paths){
  const urls=new Map();
  if(!uid||!api)return urls;
  if(photoOwner!==uid){photoStores.clear();photoOwner=uid;photoGeneration++}
  const generation=photoGeneration;
  let store=photoStores.get(bucket);
  if(!store){store=new Map();photoStores.set(bucket,store)}
  const now=Date.now(),need=[];
  for(const path of new Set((paths||[]).filter(Boolean))){
   const saved=store.get(path);
   if(saved?.until>now)urls.set(path,saved.url);
   else need.push(path);
  }
  if(!need.length)return urls;
  const {data,error}=await api.storage.from(bucket).createSignedUrls(need,7*86400);
  if(generation!==photoGeneration)return new Map();
  if(error){console.warn('写真のリンクを取得:',error);return urls}
  for(const row of data||[]){
   if(!row.path||!row.signedUrl)continue;
   urls.set(row.path,row.signedUrl);
   store.delete(row.path);
   store.set(row.path,{url:row.signedUrl,until:now+3600e3});
  }
  for(const path of store.keys()){
   if(store.size<=400)break;
   store.delete(path);
  }
  return urls;
 }

 const get=(k,ttl)=>{try{const o=JSON.parse(localStorage.getItem(P+k)||'null');if(!o||Date.now()-o.at>ttl)return null;return o.v}catch{return null}};
 const set=(k,v)=>{try{localStorage.setItem(P+k,JSON.stringify({at:Date.now(),v}))}catch{}};
 const del=k=>{try{localStorage.removeItem(P+k)}catch{}};
 const clearAll=()=>{clearPhotos();try{for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&k.startsWith(P))localStorage.removeItem(k)}}catch{}};

 // 名前とアイコン：{ n: 名前, p: 写真の保存場所 } または { x: 1 }（見つからなかった人）
 const AK=P+'authors',ATTL=3*3600e3,AMAX=800;
 const aLoad=()=>{try{return JSON.parse(localStorage.getItem(AK)||'{}')||{}}catch{return {}}};
 const aSave=o=>{try{const ks=Object.keys(o);if(ks.length>AMAX)ks.sort((a,b)=>o[a].at-o[b].at).slice(0,ks.length-AMAX).forEach(k=>delete o[k]);localStorage.setItem(AK,JSON.stringify(o))}catch{}};
 const authors={
  // 覚えている人（hit）と、Supabase に聞く必要がある人（miss）に分ける
  read(ids){const o=aLoad(),now=Date.now(),hit=new Map(),miss=[];for(const id of new Set(ids)){if(!id)continue;const c=o[id];if(c&&now-c.at<ATTL&&(c.n||c.x))hit.set(id,c);else miss.push(id)}return {hit,miss}},
  write(rows){const o=aLoad(),now=Date.now();for(const [id,r] of rows)if(id)o[id]={...r,at:now};aSave(o)},
  forget(id){const o=aLoad();delete o[id];aSave(o)}
 };
 // 自分の設定（ブロック・ミュート・メール通知・プッシュの種類・プロフィール・安心の設定）
 // 自分のIDを付けて覚える。自分で変えたら forget で消すので、次は Supabase から読み直す
 const mine={
  async get(key,uid,ttl,fetch){
   if(!uid)return fetch();
   const k='me-'+key+'-'+uid,c=get(k,ttl);
   if(c&&'d' in c)return {data:c.d,error:null};
   const r=await fetch();
   if(r&&!r.error)set(k,{d:r.data??null});
   return r;
  },
  // key を省くと、自分の設定を全部消す
  forget(key){try{const pre=P+'me-'+(key?key+'-':'');for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&k.startsWith(pre))localStorage.removeItem(k)}}catch{}}
 };
 // アプリの設定（固定のお知らせ・応援のリンク）：みんな同じ値なので10分覚える
 // 管理者が保存したときは del('set-キー') で消して、すぐ読み直す（ほかの人には最大10分遅れて届く）
 const setting=async(key,fetch,ttl=600e3)=>{const k='set-'+key,c=get(k,ttl);if(c&&'d' in c)return {data:c.d,error:null};const r=await fetch();if(r&&!r.error)set(k,{d:r.data??null});return r};
 window.kmDC={get,set,del,clearAll,photoUrls,authors,mine,setting,paintAvatar,avatarThumbPath,clearAvatars,videoBlob,clearVideo,
  originalAvatar:(api,uid,path)=>avatarUrl(api,uid,path,{original:true}),resetAvatarMode:()=>{avatarMode.until=0;del(avatarModeKey)}};
})();
