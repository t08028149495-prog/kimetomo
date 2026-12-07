/* 端末に覚えておく（Supabase への問い合わせを減らす。推奨：iPhone 12・Pixel 5 以降）
   - 名前とアイコンの保存場所（3 時間）、メンバー一覧・管理人の印・DM の最新など（それぞれの場所で時間を決める）
   - 保存のキーは「km-c-」で始める。ログアウトしたら全部消す（app.js の sync / dm.html の checkSession）
   - 端末に保存できない（プライベートモードなど）ときは、今まで通り毎回 Supabase から読むだけ */
(()=>{
 const P='km-c-';
 const photoStores=new Map();
 let photoOwner=null,photoGeneration=0;
 const removeSavedPhotoUrls=()=>{
  try{
   localStorage.removeItem('km-avatar-urls-v1');
   localStorage.removeItem('km-post-img-urls-v1');
  }catch{}
 };
 removeSavedPhotoUrls();
 const clearPhotos=()=>{
  photoStores.clear();photoOwner=null;photoGeneration++;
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
 window.kmDC={get,set,del,clearAll,photoUrls,authors,mine,setting};
})();
