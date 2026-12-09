/* プッシュ通知を種類ごとにオン／オフ（設定は Supabase の kimetomo_push_prefs。supabase/push_prefs.sql） */
(function(){
 const box=document.getElementById('km-push-kinds'),list=document.getElementById('km-push-kinds-list'),state=document.getElementById('km-push-kinds-state');
 if(!box||!list||!state)return;
 // [種類, 表示名, 管理者だけに出すか]
 const KINDS=[
  ['chat','💬 グループチャットの新着'],
  ['chat_reply','↩️ グループチャットで自分への返信'],
  ['dm','✉️ 個人チャット（DM）'],
  ['comment','🗨️ 自分の投稿へのコメント'],
  ['reply','↩️ 自分のコメントへの返信'],
  ['reaction','❤️ 自分の投稿・コメントへのリアクション'],
  ['image_post','🖼️ 画像つきの新しい投稿'],
  ['admin_notice','📢 その他のお知らせ（運営からの返事など）']
 ];
 let off=new Set(),discreet=false,loadedFor=null,saving=Promise.resolve();
 // 「ロック画面に名前を出さない」設定（supabase/push_discreet.sql）
 const dRow=document.createElement('label');dRow.className='km-email-toggle';dRow.style.marginTop='10px';
 const dCb=document.createElement('input');dCb.type='checkbox';
 const dText=document.createElement('span');dText.textContent='🤫 ロック画面に名前を出さない（「お知らせ：新しいお知らせがあります」とだけ表示）';
 dRow.append(dCb,dText);state.before(dRow);
 const sb=()=>window.client;
 function paint(){
  list.textContent='';
  for(const [kind,label,adminOnly] of KINDS){
   if(adminOnly&&!window.kmIsAdmin)continue;
   const row=document.createElement('label');row.className='km-email-toggle';
   const cb=document.createElement('input');cb.type='checkbox';cb.dataset.kind=kind;cb.checked=!off.has(kind);
   const text=document.createElement('span');text.textContent=label;
   row.append(cb,text);list.append(row);
  }
 }
 async function load(){
  const c=sb();if(!c)return;
  const {data:{session}}=await c.auth.getSession();
  const uid=session?.user?.id;
  if(!uid){loadedFor=null;return}
  if(loadedFor===uid){paint();return}
  loadedFor=uid;
  // 通知の種類の設定は端末に30分覚える（変えたら消す。js/device-cache.js）
  const f=()=>c.from('kimetomo_push_prefs').select('off_kinds,discreet').eq('user_id',uid).maybeSingle();
  const {data,error}=await (window.kmDC?window.kmDC.mine.get('push',uid,1800e3,f):f());
  if(error){state.textContent='設定を読み込めませんでした。';loadedFor=null;return}
  off=new Set(data?.off_kinds||[]);discreet=data?.discreet===true;dCb.checked=discreet;state.textContent='';paint();
 }
 function change(uid,kind,on){
  if(!uid||typeof on!=='boolean'||(kind!=='discreet'&&!KINDS.some(([id])=>id===kind)))return Promise.resolve(false);
  const apply=async()=>{
   const c=sb();
   if(!c||(await c.auth.getSession()).data.session?.user?.id!==uid)return false;
   const read=await c.from('kimetomo_push_prefs').select('off_kinds,discreet').eq('user_id',uid).maybeSingle();
   if(read.error||(await c.auth.getSession()).data.session?.user?.id!==uid)return false;
   const next=new Set(read.data?.off_kinds||[]);
   if(kind!=='discreet'){if(on)next.delete(kind);else next.add(kind)}
   const result=kind==='discreet'
    ? await c.rpc('kimetomo_set_push_discreet',{p_on:on})
    : await c.rpc('kimetomo_set_push_off',{p_kinds:[...next]});
   if(result.error||(kind==='discreet'?result.data!==on:!Array.isArray(result.data)||result.data.includes(kind)===on))return false;
   window.kmDC?.mine.forget('push');
   loadedFor=null;
   void load().catch(()=>{});
   return true;
  };
  const result=saving.then(apply);
  saving=result.catch(()=>{});
  return result;
 }
 window.kmAiPushKindChange=change;
 list.addEventListener('change',e=>{
  const cb=e.target.closest('input[data-kind]');if(!cb)return;
  const on=cb.checked;
  state.textContent='保存中…';
  void change(loadedFor,cb.dataset.kind,on).then(ok=>{
   if(!ok&&cb.checked===on)cb.checked=!on;
   state.textContent=ok?'保存しました。':'保存できませんでした。時間をおいてもう一度お試しください。';
  }).catch(()=>{if(cb.checked===on)cb.checked=!on;state.textContent='保存できませんでした。'});
 });
 dCb.addEventListener('change',()=>{
  const on=dCb.checked;
  state.textContent='保存中…';
  void change(loadedFor,'discreet',on).then(ok=>{
   if(!ok&&dCb.checked===on)dCb.checked=discreet;
   state.textContent=ok?'保存しました。':'保存できませんでした。時間をおいてもう一度お試しください。';
  }).catch(()=>{if(dCb.checked===on)dCb.checked=discreet;state.textContent='保存できませんでした。'});
 });
 // ログインして画面が使えるようになったら読み込む
 new MutationObserver(()=>{if(document.body.classList.contains('km-nav-ready'))load().catch(()=>{})})
  .observe(document.body,{attributes:true,attributeFilter:['class','data-km-tab']});
 box.addEventListener('toggle',()=>{if(box.open)load().catch(()=>{})});
})();
