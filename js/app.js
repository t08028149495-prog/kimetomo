
(()=>{'use strict';const $=id=>document.getElementById(id);let client=null,mode='login',current=null,roomNames={};Object.defineProperty(window,'client',{get:()=>client,configurable:true});Object.defineProperty(window,'current',{get:()=>current,configurable:true});window.loadTimeline=(...a)=>loadTimeline(...a);window.loadChat=(...a)=>loadChat(...a);window.loadRooms=(...a)=>loadRooms(...a);window.kmPaintImagePicker=(...a)=>kmPaintImagePicker(...a);window.kmPaintChatPhoto=(...a)=>kmPaintChatPhoto(...a);window.safeError=(...a)=>safeError(...a);window.note=(...a)=>note(...a);window.timelineStatus=(...a)=>timelineStatus(...a);window.kmLoadNotifications=(...a)=>kmLoadNotifications(...a);window.kmOpenMemberProfile=(...a)=>kmOpenMemberProfile(...a);window.timelineReadAuthors=(...a)=>timelineReadAuthors(...a);window.kmFetchAdminsOnly=(...a)=>kmFetchAdminsOnly(...a);window.kimetomoFetchAdmins=(...a)=>kimetomoFetchAdmins(...a);
// Cloudflare Turnstile（ロボット対策）。サイトキーが空なら何もしない
const KM_TURNSTILE_SITEKEY='0x4AAAAAAFxjUI3RtokAXDU_';
const kmCaptcha=(()=>{
 let token=null,widget=null,script=null,loadTimer=null;
 const status=$('km-captcha-status'),message=$('km-captcha-error');
 const failed='ロボット確認ができませんでした。Safari や Chrome で開き、通信が戻ってからもう一度お試しください。';
 function setStatus(text){message.textContent=text;status.classList.toggle('hide',!text)}
 function fail(text=failed){clearTimeout(loadTimer);token=null;setStatus(text)}
 function render(){
  if(widget!==null||!window.turnstile)return;
  clearTimeout(loadTimer);setStatus('');
  try{
   widget=window.turnstile.render('#km-captcha',{
    sitekey:KM_TURNSTILE_SITEKEY,theme:'light',language:'ja',
    callback:t=>{token=t;setStatus('')},
    'expired-callback':()=>fail('ロボット確認の有効期限が切れました。もう一度確認してください。'),
    'timeout-callback':()=>fail('ロボット確認の時間が過ぎました。もう一度確認してください。'),
    'error-callback':()=>fail()
   });
  }catch{fail()}
 }
 function load(){
  if(!KM_TURNSTILE_SITEKEY||widget!==null||script)return;
  if(window.turnstile){render();return}
  window.kmTurnstileLoaded=render;
  const sc=document.createElement('script');script=sc;
  sc.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=kmTurnstileLoaded';
  sc.async=true;
  sc.onerror=()=>{if(script===sc)fail()};
  loadTimer=setTimeout(()=>{if(script===sc&&widget===null)fail()},10000);
  document.head.append(sc);
 }
 function reset(){
  token=null;setStatus('');
  if(widget!==null&&window.turnstile){try{window.turnstile.reset(widget)}catch{fail()}}
 }
 $('km-captcha-retry').onclick=()=>{
  if(widget!==null){reset();return}
  clearTimeout(loadTimer);script?.remove();script=null;setStatus('');load();
 };
 return{load,ready:()=>!KM_TURNSTILE_SITEKEY||!!token,token:()=>token||undefined,reset,
  message:()=>message.textContent||'ロボットでないことの確認中です。少し待ってから、もう一度押してください。'};
})();
const kmTimeAgo=v=>{const d=new Date(v),diff=(Date.now()-d.getTime())/1000;if(diff<60)return 'たった今';if(diff<3600)return Math.floor(diff/60)+'分前';if(diff<86400&&d.getDate()===new Date().getDate())return Math.floor(diff/3600)+'時間前';const y=new Date(Date.now()-86400000);const hm=d.toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'});if(d.toDateString()===y.toDateString())return '昨日 '+hm;if(d.getFullYear()===new Date().getFullYear())return (d.getMonth()+1)+'/'+d.getDate()+' '+hm;return d.getFullYear()+'/'+(d.getMonth()+1)+'/'+d.getDate()};window.kmTimeAgo=kmTimeAgo;window.kmDisplayNames=async ids=>{const m=new Map();if(!ids.length)return m;/* 端末に覚えた名前を使い、知らない人だけ聞く（kmReadAuthorRows） */const p=await kmReadAuthorRows(ids);for(const [id,v] of p)if(v.name)m.set(id,v.name);return m};const show=(id,on)=>$(id).classList.toggle('hide',!on);/* 性別は表から直接読まず、関数で受け取る（「表示しない」にした人の性別は、本人以外には空で届く。supabase/gender_private.sql）。関数がまだ無いときは前の読み方 */const kmWithGender=async(r,uid)=>{if(r?.error||!r?.data)return r;const t=await client.rpc('kimetomo_profile_tags',{p_ids:[uid]});if(!t.error){r.data.gender=t.data?.[0]?.gender??null;return r}const g=await client.from('kimetomo_user_profiles').select('gender').eq('user_id',uid).maybeSingle();r.data.gender=g.error?null:(g.data?.gender??null);return r};/* プロフィールの保存：書き換え→行が無ければ作る（上書き保存 upsert は、性別の列を読めないと断られるので使わない） */const kmSaveProfileRow=async row=>{const {user_id,...rest}=row;const u=await client.from('kimetomo_user_profiles').update(rest).eq('user_id',user_id).select('user_id');if(u.error||u.data?.length)return u;return await client.from('kimetomo_user_profiles').insert(row)};const note=(msg,kind='')=>{/* ログイン画面が出ているときは「ログインする」のすぐ下に出す（下の #notice は見えない場所なので） */const a=$('km-auth-msg'),onAuth=!!a&&!$('auth')?.classList.contains('hide');if(a){a.textContent=onAuth?msg:'';a.className=onAuth&&msg?'notice '+kind:'hide';if(onAuth&&msg)a.scrollIntoView?.({block:'nearest',behavior:'smooth'})}if(onAuth)msg='';$('notice').textContent=msg;$('notice').className=msg?'notice '+kind:''};const safeError=e=>{const m=e?.message||String(e);if(m.includes('管理者になりすます事はできません'))return '管理者になりすます事はできません。';if(m.includes('投稿の間隔が短すぎます')){const n=m.match(/あと (\d+) 秒/);return '投稿は1分に1回までです。'+(n?'あと'+n[1]+'秒':'少し')+'まってから投稿してください。'}if(m.includes('チャットの送信が多すぎます')){const n=m.match(/あと (\d+) 秒/);return 'グループは1分に2件までです。'+(n?'あと'+n[1]+'秒':'少し')+'まってから送ってください。'}if(m.includes('投稿が集中しています'))return '連続投稿の上限に達しました。少し時間をおいてから試してください。';if(/failed to fetch|load failed|networkerror|network request failed|fetch failed|timeout|timed out/i.test(m))return '通信できませんでした。電波の良いところで、もう一度お試しください。';if(/jwt expired|invalid jwt|refresh token/i.test(m))return 'ログインの有効期限が切れました。開き直すか、もう一度ログインしてください。';return m};const busy=(id,b)=>$(id).disabled=b;
function configure(url,key){
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url))throw Error('Project URLを確認してください');
 if(!key||key.length<20)throw Error('公開用キーを確認してください');
 if(key.startsWith('sb_secret_') || key.startsWith('eyJ') && key.includes('service_role'))throw Error('秘密キーは使用できません');
 client=window.supabase.createClient(url.replace(/\/$/,''),key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
 const finishLoading=()=>{const el=$('km-session-loading');if(el)el.classList.add('hide')};
 // ログアウトやアカウントの切り替えが起きたら、先に始めた確認結果を破棄する。
 let authVersion=0;
 client.auth.onAuthStateChange((event,session)=>{
   if(event==='SIGNED_OUT'){++authVersion;sync(null);finishLoading()}
   else if((event==='SIGNED_IN'||(kmOfflineWait&&event==='TOKEN_REFRESHED')) && session?.user && current?.id!==session.user.id){
     const version=++authVersion;
     kmHideOffline();
     if(current)sync(null);
     setTimeout(async()=>{
       if(version!==authVersion)return;
       await sync(session.user);
       finishLoading();
     },0);
   }
 });
 client.auth.getSession().then(async ({data,error})=>{
   if(authVersion)return;
   if(error){if(kmOfflineError(error)){kmShowOffline();return}await sync(null);note('ログイン状態を確認できませんでした。再度ログインしてください。','error');return;}
   if(!data?.session){await sync(null);return;}
   await sync(data.session.user);
 }).catch(async(e)=>{if(authVersion)return;console.warn('セッション復元:',e);if(kmOfflineError(e)){kmShowOffline();return}await sync(null)}).finally(finishLoading);
}
// 起動時は「保存済みのログイン」と「ログインした合図」の両方から同時に呼ばれることがある。
// 同じ人の確認が進行中なら1回にまとめる（2回走ると、起動時の問い合わせがほぼ全部2倍になるため）
var kmSyncP=null,kmSyncKey=null,kmSyncVersion=0;
let kmPendingUser=null;
// 電波が不安定なまま開いたとき：ログイン画面には戻さず、知らせと「もう一度読み込む」を出す（つながったら自分で読み込み直す）
var kmOfflineWait=false;
function kmOfflineError(e){
 const status=e?.status;
 return navigator.onLine===false||e?.name==='AuthRetryableFetchError'||
  e?.code==='request_timeout'||status===408||status===429||(status>=500&&status<600)||
  (!status&&/fetch|network|load failed|timeout|timed out/i.test(e?.message||''));
}
function kmReloadBox(text){
 if($('km-offline'))return;
 const box=document.createElement('div');box.id='km-offline';box.className='panel';box.setAttribute('role','alert');
 const p=document.createElement('p');p.textContent=text;
 const b=document.createElement('button');b.type='button';b.className='full';b.textContent='もう一度読み込む';b.onclick=()=>location.reload();
 box.append(p,b);$('auth').before(box);
}
function kmShowOffline(){kmOfflineWait=true;kmReloadBox('📶 一時的に接続できませんでした。少し待って、もう一度読み込んでください。');addEventListener('online',()=>{if(kmOfflineWait)location.reload()},{once:true})}
function kmHideOffline(){kmOfflineWait=false;$('km-offline')?.remove()}
function sync(user){
 const key=user?.id||'';
 if(kmSyncP&&kmSyncKey===key)return kmSyncP;
 kmSyncKey=key;
 const pending=kmSyncNow(user,++kmSyncVersion).finally(()=>{
  if(kmSyncP===pending){kmSyncP=null;kmSyncKey=null}
 });
 kmSyncP=pending;
 return pending;
}
function kmPlaceAccountActions(status){
 const panel=$('logout-panel'),target=status==='pending'||status==='rejected'?$(status):null;
 if(target){if(panel.parentElement!==target)target.append(panel)}
 else{const home=$('km-logout-home');if(home.nextElementSibling!==panel)home.after(panel)}
}
function kmHideMember(){
 window.kmDC?.clearVideo();
 show('member',false);
 show('timeline',false);
 show('chat',false);
 show('admin',false);
 show('my-profile',false);
 kmSetNavReady(false);
 window.kmIsAdmin=false;
 kmStopNotifications();
 $('km-notify-list').replaceChildren();
 kmCloseMemberProfile();
 $('timeline-feed').replaceChildren();
 $('chat-feed').replaceChildren();
 kmTimelineCursor=null;
 myProfileLoaded=false;
 kmProfileClean();
 $('my-avatar').textContent='友';
 $('my-avatar-preview').removeAttribute('src');
 kmEmailInput.value='';
 delete kmEmailInput.dataset.kmDirty;
 leaveChat();
}
async function kmSyncNow(user,version){
 const isLatest=()=>version===kmSyncVersion;
 if(current?.id!==user?.id||user?.is_anonymous){
  current=null;
  kmClearVideoPick();
  window.kmDC?.clearAvatars();
  window.kmResetParticipation?.();
  window.kmResetInvites?.();
  window.kmResetWroom?.();
  kmHideMember();
 }
 kmPendingUser=null;
 show('km-mfa',false);
 if(!user||user.is_anonymous){
  kmMfaUser=null;
  show('auth',true);
  kmPlaceAccountActions(null);
  show('pending',false);
  show('rejected',false);
  window.kmDC?.clearAll();
  kmBlocked.clear();
  window.kmMuted?.clear();
  kmCaptcha.load();
  document.querySelectorAll('[data-km-presence="me"]').forEach(w=>w.classList.remove('km-admin-ring','km-manager-ring'));
  kmPaintImagePicker();
  if(new URLSearchParams(location.search).get('invite')){
   authMode('signup');
   requestAnimationFrame(()=>$('auth').scrollIntoView({block:'start'}));
  }
  return;
 }
 try{
  // 端末のセッションは本人確認の手がかりに使い、会員画面はサーバーの確認後に開く。
  const verified=await client.auth.getUser();
  if(!isLatest())return;
  if(verified.error&&kmOfflineError(verified.error))throw verified.error;
  if(verified.error||!verified.data?.user||verified.data.user.id!==user.id||verified.data.user.is_anonymous){
   await sync(null);
   note('ログイン状態を確認できませんでした。もう一度ログインしてください。','error');
   return;
  }
  user=verified.data.user;
  const {data:level,error:mfaError}=await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if(!isLatest())return;
  if(mfaError)throw mfaError;
  if(level?.nextLevel==='aal2'&&level.currentLevel!=='aal2'){kmMfaGate(user);return}
  const {data,error}=await client.from('circle_profiles').select('status,is_admin').eq('user_id',user.id).single();
  if(!isLatest())return;
  if(error)throw error;
  kmHideOffline();
  show('auth',false);
  show('pending',data.status==='pending');
  show('rejected',data.status==='rejected');
  kmPlaceAccountActions(data.status);
  $('km-session-loading')?.classList.add('hide');
  if(data.status!=='approved'){
   current=null;
   kmPendingUser=user;
   kmHideMember();
   window.kmDC?.clearAll();
   return;
  }
  current=user;
  $('account').textContent=user.user_metadata?.display_name||'メンバー';
  show('member',true);
  show('chat',true);
  show('timeline',true);
  window.kmIsAdmin=!!data.is_admin;
  show('admin',window.kmIsAdmin);
  document.querySelectorAll('[data-km-presence="me"]').forEach(w=>{
   w.classList.toggle('km-admin-ring',window.kmIsAdmin);
   w.classList.toggle('km-manager-ring',!window.kmIsAdmin&&!!window.kmManagers?.has(user.id));
  });
  $('km-nav-admin')?.classList.toggle('hide',!window.kmIsAdmin);
  if(!window.kmIsAdmin&&window.kmActiveTab==='admin'){
   window.kmActiveTab='timeline';
   const u=new URL(location.href);
   u.searchParams.delete('tab');
   history.replaceState(null,'',u.pathname+u.search+u.hash);
  }
  kmSetNavReady(true);
  kmPaintImagePicker();
  kmStartNotifications();
  const visibility=kmLoadBlocks();
  loadTimeline({visibility});
  visibility.then(()=>{if(current?.id===user.id)loadRooms()}).catch(e=>console.warn('ルームの読み込み:',e));
  if(!myProfileLoaded)loadMyProfile();
  if(window.kmIsAdmin)loadRequests();
 }catch(e){
  if(!isLatest())return;
  current=null;
  kmHideMember();
  if(kmOfflineError(e)){kmShowOffline();return}
  note('プロフィール取得エラー: '+safeError(e),'error');
  kmReloadBox('📶 読み込めませんでした。電波のよい場所で、もう一度読み込んでください。');
 }
}
// ブロックしたメンバー（自分の画面から投稿・コメント・チャットを隠す）
let kmBlocked=new Set();
window.kmIsBlocked=id=>kmBlocked.has(id);
window.kmTimelineHiddenIds=()=>new Set([...kmBlocked,...(window.kmMuted||[])]);
async function kmLoadBlocks(){
 const uid=current?.id;
 if(!uid)return;
 const read=()=>client.from('user_blocks').select('blocked_id').eq('blocker_id',uid);
 const [{data,error}]=await Promise.all([
  window.kmDC?window.kmDC.mine.get('blocks',uid,1800e3,read):read(),
  window.kmLoadMutes?.()
 ]);
 if(current?.id!==uid)return;
 if(!error)kmBlocked=new Set((data||[]).map(r=>r.blocked_id));
 window.dispatchEvent(new Event('km-timeline-visibility'));
}
let myProfileLoaded=false;
function profileStatus(t){$('my-profile-status').textContent=t||''}
// プロフィールの写真も、認証付きで取得し、同じページで何度開いても再取得しない。
async function getAvatarUrl(path){
 return window.kmDC.originalAvatar(client,current?.id,path);
}
function kmPaintSmallAvatar(img,path,fallback){
 window.kmDC.paintAvatar(img,client,()=>current?.id,path,fallback);
}
window.kmPaintSmallAvatar=kmPaintSmallAvatar;
/* 上部（タイムライン・グループ）の自分の名前の横に、プロフィール写真を出す。写真がなければ名前の1文字目 */
function kmPaintHeaderAvatar(path,name){
 const box=$('my-avatar');if(!box)return;
 box.textContent=(name||'友').slice(0,1);
 if(!path)return;
 const img=document.createElement('img');img.alt='';img.decoding='async';
 img.style.cssText='position:absolute;inset:0;width:100%;height:100%;border-radius:50%;object-fit:cover;display:block';
 kmPaintSmallAvatar(img,path,()=>img.remove());
 box.style.position='relative';box.style.overflow='hidden';box.append(img);
}
/* 📧 メール通知（任意）：登録・確認メール・コメント返信／DMごとのオンオフ（supabase/email_notify.sql・functions/kimetomo-email） */
let kmEmailLoadVersion=0,kmEmailPrefsSaving=false;
const kmEmailInput=$('km-email-input');
kmEmailInput.addEventListener('input',()=>{kmEmailInput.dataset.kmDirty='1'});
async function kmEmailLoad(){
 const st=$('km-email-state');if(!st||!current||kmEmailPrefsSaving)return;
 const uid=current.id,version=++kmEmailLoadVersion;
 try{
  // 開いたときの1回目だけ、端末に30分覚えた設定を使う。
  const getEmail=()=>client.rpc('kimetomo_my_email');
  if(window.kmEmailLoaded)window.kmDC?.mine.forget('email');
  window.kmEmailLoaded=true;
  const {data,error}=await (window.kmDC?window.kmDC.mine.get('email',uid,1800e3,getEmail):getEmail());
  if(current?.id!==uid||version!==kmEmailLoadVersion){window.kmDC?.mine.forget('email');return}
  if(error)throw error;
  kmEmailPaint(Array.isArray(data)?data[0]:data);
 }catch(e){if(current?.id===uid&&version===kmEmailLoadVersion)st.textContent='メール通知の設定を読み込めません: '+safeError(e)}
}
function kmEmailPaint(r){const has=!!r?.email,ok=has&&r.verified;if(!kmEmailInput.dataset.kmDirty)kmEmailInput.value=r?.email||'';$('km-email-badge').textContent=ok?'（登録済み）':has?'（確認待ち）':'';$('km-email-state').textContent=!has?'まだ登録していません。':ok?'✅ 登録済みです。下のチェックで、知らせる内容を選べます。':'確認待ちです。下の案内を見てください。';$('km-email-save').textContent=has&&!ok?'確認メールをもう一度送る':has?'メールアドレスを変更する':'登録して確認メールを送る';for(const [id,k] of [['km-email-reply','notify_reply'],['km-email-dm','notify_dm']]){const c=$(id);c.checked=ok&&!!r[k];c.disabled=!ok}$('km-email-remove').classList.toggle('hide',!has);$('km-email-help').classList.toggle('hide',!(has&&!ok))}
async function kmEmailInvokeError(r){let m=r.error?.message||'送信に失敗しました';try{const j=await r.error.context.json();if(j?.error)m=j.error}catch{}return new Error(m)}
$('km-email-save').onclick=async()=>{const b=$('km-email-save'),st=$('km-email-state'),email=$('km-email-input').value.trim();if(!email){st.textContent='メールアドレスを入力してください。';return}b.disabled=true;st.textContent='送信中…';try{const {data,error}=await client.rpc('kimetomo_set_email',{p_email:email});if(error)throw error;if(data==='sent'){const r=await client.functions.invoke('kimetomo-email',{body:{action:'send_verify'}});if(r.error)throw await kmEmailInvokeError(r)}if(kmEmailInput.value.trim()===email)delete kmEmailInput.dataset.kmDirty;await kmEmailLoad()}catch(e){st.textContent=safeError(e)}finally{b.disabled=false}};
const kmEmailChecks=[$('km-email-reply'),$('km-email-dm')];
window.kmAiEmailChange=async(uid,kind,on)=>{
 if(!uid||current?.id!==uid||kmEmailPrefsSaving||!['dm','reply','both'].includes(kind)||typeof on!=='boolean')return false;
 kmEmailPrefsSaving=true;++kmEmailLoadVersion;
 kmEmailChecks.forEach(input=>{input.disabled=true});
 try{
  const {data,error}=await client.rpc('kimetomo_my_email');
  const required=Array.isArray(data)?data[0]:data;
  if(error||current?.id!==uid||!required?.verified)return false;
  const {error:saveError}=await client.rpc('kimetomo_set_email_notify',{p_reply:kind==='dm'?null:on,p_dm:kind==='reply'?null:on});
  if(saveError)throw saveError;
  window.kmDC?.mine.forget('email');
  return true;
 }finally{
  kmEmailPrefsSaving=false;
  if(current)void kmEmailLoad();
 }
};
for(const check of kmEmailChecks)check.onchange=async()=>{
 if(kmEmailPrefsSaving||!current)return;
 const uid=current.id,st=$('km-email-state');
 const [p_reply,p_dm]=kmEmailChecks.map(input=>input.checked);
 kmEmailPrefsSaving=true;++kmEmailLoadVersion;
 kmEmailChecks.forEach(input=>{input.disabled=true});
 try{
  const {error}=await client.rpc('kimetomo_set_email_notify',{p_reply,p_dm});if(error)throw error;
  window.kmDC?.mine.forget('email');
  if(current?.id===uid)st.textContent='✅ 保存しました。';
 }catch(e){if(current?.id===uid){check.checked=!check.checked;st.textContent='保存できません: '+safeError(e)}}
 finally{
  kmEmailPrefsSaving=false;
  if(current?.id===uid)kmEmailChecks.forEach(input=>{input.disabled=false});
  else if(current)kmEmailLoad();
 }
};
$('km-email-remove').onclick=async()=>{if(!confirm('メールアドレスの登録をやめますか？\nメールでのお知らせが届かなくなります。'))return;try{const {error}=await client.rpc('kimetomo_set_email',{p_email:''});if(error)throw error;delete kmEmailInput.dataset.kmDirty;await kmEmailLoad()}catch(e){$('km-email-state').textContent=safeError(e)}};
(()=>{const r=new URLSearchParams(location.search).get('email');if(!r)return;const msg={verified:'✅ メールアドレスの登録が完了しました。コメント・返信やDMが届くと、メールでもお知らせします。','off-dm':'DMのメール通知をオフにしました。プロフィール画面からいつでもオンに戻せます。','off-reply':'コメント・返信のメール通知をオフにしました。プロフィール画面からいつでもオンに戻せます。',invalid:'リンクが無効か、期限が切れています。プロフィール画面からもう一度お試しください。'}[r];try{history.replaceState(null,'',location.pathname+location.hash)}catch{}if(msg)setTimeout(()=>alert(msg),300)})();
(async()=>{const q=new URLSearchParams(location.search),v=q.get('email_verify'),off=q.get('email_off'),kind=q.get('kind');if(!v&&!off)return;window.kmDC?.mine.forget('email');try{history.replaceState(null,'',location.pathname+location.hash)}catch{}let ok=false;try{const r=await fetch('https://hazcwbczsswjptvblpwt.supabase.co/functions/v1/kimetomo-email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(v?{action:'verify',token:v}:{action:'off',token:off,kind})});ok=!!(await r.json()).ok}catch{}const msg=!ok?'リンクが無効か、期限が切れています。プロフィール画面からもう一度お試しください。':v?'✅ メールアドレスの登録が完了しました。コメント・返信やDMが届くと、メールでもお知らせします。':kind==='dm'?'DMのメール通知をオフにしました。プロフィール画面からいつでもオンに戻せます。':'コメント・返信のメール通知をオフにしました。プロフィール画面からいつでもオンに戻せます。';setTimeout(()=>alert(msg),300);if(ok&&current)kmEmailLoad()})();
// 書きかけがある間は、読み直しで入力欄を上書きしない（保存した・編集をやめた・ログアウトしたら元に戻す）
for(const t of ['input','change'])$('km-profile-edit')?.addEventListener(t,e=>{if(e.target?.dataset)e.target.dataset.kmDirty='1'});
function kmProfileFill(id,v){const e=$(id);if(e&&!e.dataset.kmDirty)e.value=v}
// 設定画面とAI画面は同じ本人のプロフィールを部分更新する。
async function kmWriteOwnProfilePatch(uid, row){
 if(!uid||current?.id!==uid||!document.body.classList.contains('km-nav-ready'))throw new Error('ログインし直してください。');
 const fields=Object.keys(row);
 if(fields.length!==1||!['display_name','bio','gender','age_range','prefecture','dm_policy','gender_hidden','women_badge'].includes(fields[0]))throw new Error('この項目は変更できません。');
 const update=()=>client.from('kimetomo_user_profiles').update(row).eq('user_id',uid).select('user_id');
 let {data,error}=await update();
 if(error)throw error;
 if(data?.length)return;
 if(current?.id!==uid)throw new Error('ログイン状態が変わりました。');
 const name=window.kmMyName||current.user_metadata?.display_name||'メンバー';
 ({error}=await client.from('kimetomo_user_profiles').insert({display_name:name,...row,user_id:uid}));
 if(error?.code==='23505'&&current?.id===uid){
  ({data,error}=await update());
  if(!error&&!data?.length)throw new Error('プロフィールを保存できませんでした。');
 }
 if(error)throw error;
}
window.kmWriteOwnProfilePatch=kmWriteOwnProfilePatch;
window.kmAiProfileChange=async function(uid,field,value){
 if(!uid||current?.id!==uid||!document.body.classList.contains('km-nav-ready'))return false;
 const options={gender:'my-profile-gender',age_range:'my-profile-age',prefecture:'my-profile-pref'};
 if(field==='display_name'){
  if(typeof value!=='string'||!value.trim()||value.length>60)return false;
  const {data:allowed,error}=await client.rpc('kimetomo_imp_name_ok',{p_name:value});
  if(error||allowed!==true||current?.id!==uid)return false;
  if(value.toLowerCase()!==String(window.kmMyName||'').toLowerCase()){
   const {data:taken,error:check}=await client.rpc('kimetomo_name_taken',{p_name:value.normalize('NFC')});
   if(check||taken!==false||current?.id!==uid)return false;
  }
 }else if(field==='bio'){
  if(typeof value!=='string'||value.length>200)return false;
 }else if(Object.hasOwn(options,field)){
  if(value!==null&&![...($(options[field])?.options||[])].some(option=>option.value===value))return false;
 }else return false;
 await kmWriteOwnProfilePatch(uid,{[field]:value});
 if(current?.id===uid){
  window.kmDC?.authors.forget(uid);
  window.kmDC?.mine.forget('profile');
  if(field==='prefecture')window.kmPrefSet?.(uid,value);
  void loadMyProfile();
 }
 return true;
};
function kmProfileClean(){
 const dirty=$('km-profile-edit')?.querySelectorAll('[data-km-dirty]')||[];
 for(const input of dirty)delete input.dataset.kmDirty;
 const photo=$('my-profile-photo'),preview=$('my-avatar-preview');
 const changed=dirty.length||photo?.value||window.kmAvatarCropBlob;
 if(photo)photo.value='';
 window.kmAvatarCropBlob=null;
 const src=preview?.getAttribute('src');
 if(src?.startsWith('blob:')){URL.revokeObjectURL(src);preview.removeAttribute('src')}
 return !!changed;
}
$('km-profile-edit-btn')?.addEventListener('click',()=>setTimeout(()=>{if($('km-profile-edit').classList.contains('hide')&&kmProfileClean())loadMyProfile()},0));
async function loadMyProfile(){const uid=current?.id;if(!uid)return;profileStatus('読み込み中…');try{/* 自分のプロフィールは端末に10分覚える（保存したら消す） */const kmF=async()=>kmWithGender(await client.from('kimetomo_user_profiles').select('display_name,bio,avatar_path,age_range,gender_hidden,prefecture').eq('user_id',current.id).maybeSingle(),current.id);let {data,error}=await (window.kmDC?window.kmDC.mine.get('profile',current.id,600e3,kmF):kmF());if(error&&/gender_hidden|prefecture/.test(error.message||''))({data,error}=await client.from('kimetomo_user_profiles').select('display_name,bio,avatar_path,gender,age_range').eq('user_id',current.id).maybeSingle());if(error&&/gender|age_range/.test(error.message||'')){({data,error}=await client.from('kimetomo_user_profiles').select('display_name,bio,avatar_path').eq('user_id',current.id).maybeSingle())}if(error)throw error;kmProfileFill('my-profile-gender',data?.gender||'');kmProfileFill('my-profile-age',data?.age_range||'');kmProfileFill('my-profile-pref',data?.prefecture||'');window.kmPrefSet?.(current.id,data?.prefecture||'');window.kmPaintGenderSelect?.();window.kmGenderSet?.(current.id,data?.gender_hidden?'':(data?.gender||''));$('km-my-tags').replaceChildren(...(window.kmProfileTags?.(data)||[]));const name=data?.display_name||current.user_metadata?.display_name||'メンバー';kmProfileFill('my-profile-name',name);kmProfileFill('my-profile-bio',data?.bio||'');window.kmMyName=name;$('km-bio-view').textContent=data?.bio?.trim()||'自己紹介はまだありません。「編集」から書いてみよう';$('my-profile-title').textContent=name;if(data?.prefecture)$('my-profile-title').append(Object.assign(document.createElement('span'),{className:'km-pref',textContent:'＠'+data.prefecture}));$('km-login-id').textContent=current.user_metadata?.username||current.user_metadata?.display_name||'（メールアドレスでログイン）';if(current.user_metadata?.username)kmRememberName(current.user_metadata.username);$('my-avatar').textContent=name.slice(0,1);$('my-avatar-fallback').textContent=name.slice(0,1);/* 名前は箱に入れて、長いときは名前だけ「…」にする（＠○○県・王冠は残す） */$('account').replaceChildren(Object.assign(document.createElement('span'),{className:'km-acc-n',textContent:name}));$('account').dataset.kmUid=current.id;if(current){const kmB=kimetomoBadge(current.id,await kimetomoFetchAdmins(client));if(kmB)$('account').append(kmB)}if(current?.id!==uid)return;kmPaintHeaderAvatar(data?.avatar_path,name);const url=window.kmActiveTab==='profile'?await getAvatarUrl(data?.avatar_path):null;if(current?.id!==uid)return;if(!$('my-profile-photo').files?.length&&!window.kmAvatarCropBlob){const preview=$('my-avatar-preview');preview.style.display=url?'block':'none';$('my-avatar-fallback').style.display=url?'none':'grid';if(url)preview.src=url;else preview.removeAttribute('src');}profileStatus('');myProfileLoaded=true;kmEmailLoad();Promise.resolve(window.kmSafetyLoad?.()).catch(()=>{}).then(()=>window.kmWomenGuide?.(data?.gender))}catch(e){profileStatus('読み込み失敗: '+safeError(e))}}
async function makeAvatar(file){if(!file.type.startsWith('image/')||file.type==='image/gif')throw Error('写真（画像）を選んでください');if(!file.size||file.size>50*1024*1024)throw Error('写真は50MB以下にしてください');const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();if(img.width*img.height>100000000)throw Error('画像が大きすぎます');const scale=Math.min(1,320/img.width,320/img.height);const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('画像変換に失敗しました')),'image/jpeg',.75));if(blob.type!=='image/jpeg')throw Error('このブラウザではJPEG画像に変換できません');if(blob.size>2*1024*1024)throw Error('圧縮後の画像が2MBを超えました');return blob}finally{URL.revokeObjectURL(url)}}
async function kmUploadAvatarThumb(path,blob){
 const url=URL.createObjectURL(blob);
 try{
  const img=new Image();img.src=url;await img.decode();
  const scale=Math.min(1,96/img.width,96/img.height);
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.width*scale));
  canvas.height=Math.max(1,Math.round(img.height*scale));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const thumb=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.75));
  if(thumb?.type!=='image/webp'||thumb.size>=blob.size)return;
  const {error}=await client.storage.from('kimetomo-profile-avatars').upload(
   window.kmDC.avatarThumbPath(path),thumb,{contentType:'image/webp',cacheControl:'0'}
  );
  if(error)throw error;
 }catch(error){console.warn('プロフィール写真の縮小画像を保存できませんでした',error)}
 finally{URL.revokeObjectURL(url)}
}
async function saveMyProfile(){if(!current)return;window.kmDC?.authors.forget(current.id);window.kmDC?.mine.forget();const name=$('my-profile-name').value.trim(),bio=$('my-profile-bio').value.trim(),file=$('my-profile-photo').files?.[0];if(!name||name.length>60||bio.length>200){profileStatus('名前は1〜60文字、自己紹介は200文字以内で入力してください');return}busy('my-profile-save',true);profileStatus('保存中…');try{{const {data:impOk}=await client.rpc('kimetomo_imp_name_ok',{p_name:name});if(impOk===false){profileStatus('管理者になりすます事はできません。');return}}const kmRenamed=name.toLowerCase()!==String(window.kmMyName||'').toLowerCase();if(kmRenamed){/* 名前でもログインできるので、ほかの人と同じ名前にはしない（supabase/login_by_name.sql） */const {data:taken}=await client.rpc('kimetomo_name_taken',{p_name:name.normalize('NFC')});if(taken===true){profileStatus('この名前は、ほかの人が使っています。少し変えてください（例：数字や絵文字を足す）。');return}}let avatar_path; if(file){const blob=window.kmAvatarCropBlob||await makeAvatar(file);avatar_path=current.id+'/'+crypto.randomUUID()+'.jpg';const {error:upError}=await client.storage.from('kimetomo-profile-avatars').upload(avatar_path,blob,{contentType:'image/jpeg',upsert:false,cacheControl:'31536000'});if(upError)throw upError;await kmUploadAvatarThumb(avatar_path,blob)}const row={user_id:current.id,display_name:name,bio,gender:$('my-profile-gender').value||null,age_range:$('my-profile-age').value||null};if($('my-profile-pref'))row.prefecture=$('my-profile-pref').value||null;if(avatar_path)row.avatar_path=avatar_path;let {error}=await kmSaveProfileRow(row);if(error&&/gender|age_range|prefecture/.test(error.message||'')){delete row.gender;delete row.age_range;delete row.prefecture;({error}=await kmSaveProfileRow(row));if(!error){console.warn('追加のプロフィール項目に未対応です');profileStatus('性別・年齢・地域は保存できませんでした。')}}if(error)throw error;$('my-profile-photo').value='';window.kmAvatarCropBlob=null;kmProfileClean();await loadMyProfile();$('km-profile-edit').classList.add('hide');$('km-profile-edit-btn').textContent='✏️ 編集';await loadTimeline();const kmLid=current.user_metadata?.username;profileStatus(kmRenamed&&kmLid&&kmLid.toLowerCase()!==name.toLowerCase()?'保存しました。これからは、今の名前「'+name+'」でも、登録したときの名前「'+kmLid+'」でもログインできます。':'保存しました')}catch(e){profileStatus('保存失敗: '+safeError(e))}finally{busy('my-profile-save',false)}}
$('my-profile-open').onclick=async()=>{if(!document.body.classList.contains('km-nav-ready'))return;if(window.kmActiveTab!=='profile'){document.querySelector('.km-bottom-nav [data-km-go="profile"]')?.click();return}show('my-profile',true);if(myProfileLoaded&&!$('km-profile-edit').classList.contains('hide'))return;await loadMyProfile()};$('my-profile-save').onclick=saveMyProfile;
const KM_LOGIN_DOMAIN='users.kimetomo.example';
const KM_USERNAME_PATTERN=/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々〆ヶA-Za-z0-9]{3,20}$/u;
function kmNormalizeUsername(name){return name.trim().normalize('NFC').toLowerCase()}
async function kmUsernameEmail(name){
 const normalized=kmNormalizeUsername(name);
 // 半角英数字だけの既存アカウントは認証先を変更しない。
 if(/^[a-z0-9]{3,20}$/.test(normalized))return normalized+'@'+KM_LOGIN_DOMAIN;
 // 日本語はSupabase Authのメールローカル部に直接使用せず、SHA-256で固定長に変換する。
 const bytes=new TextEncoder().encode('kimetomo-username-v1:'+normalized);
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 const hex=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
 return 'jp-'+hex+'@'+KM_LOGIN_DOMAIN;
}
// ログインに使うアドレスを探す：ログインIDならそのまま、表示名を変えた人は「今の名前」からも探す（supabase/login_by_name.sql）
async function kmLoginEmail(name){
 const email=await kmUsernameEmail(name);
 try{const {data,error}=await client.rpc('kimetomo_login_email',{p_name:name.trim().normalize('NFC'),p_email:email});if(!error&&typeof data==='string'&&data)return data}catch{}
 return email;
}
/* 🔑 パスワードを忘れた方：確認済みのメール通知アドレスに再設定リンクを送る（functions/kimetomo-email・supabase/password_reset.sql） */
const KM_EMAIL_FN='https://hazcwbczsswjptvblpwt.supabase.co/functions/v1/kimetomo-email';
async function kmEmailFn(body){const r=await fetch(KM_EMAIL_FN,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});let j={};try{j=await r.json()}catch{}if(!r.ok&&!j.error)j.error='通信に失敗しました（'+r.status+'）';return j}
let kmPwrToken=null;
function kmPwrOpen(mode){show('auth',false);show('km-pw-reset',true);$('km-pwr-request').classList.toggle('hide',mode!=='request');$('km-pwr-set').classList.toggle('hide',mode!=='set');$('km-pwr-status').textContent='';requestAnimationFrame(()=>$('km-pw-reset').scrollIntoView({block:'start'}))}
function kmPwrClose(){show('km-pw-reset',false);kmPwrToken=null;if(!current){show('auth',true);authMode('login')}}
$('km-forgot').onclick=()=>{$('km-pwr-login').value=$('km-username')?.value||'';kmPwrOpen('request')};
$('km-pwr-back').onclick=kmPwrClose;
$('km-pwr-send').onclick=async()=>{const st=$('km-pwr-status'),b=$('km-pwr-send'),v=$('km-pwr-login').value.trim();if(!v){st.textContent='ユーザー名を入力してください。';return}b.disabled=true;st.textContent='送信中…';try{const login_email=v.includes('@')?v.toLowerCase():await kmLoginEmail(v);const j=await kmEmailFn({action:'pw_reset_request',login_email});if(j.error)throw new Error(j.error);st.textContent='📩 確認済みのメールアドレスが登録されていれば、再設定のメールを送りました（差出人：noreply@kimetomo.com、件名「【キメ友】パスワードの再設定」）。届かないときは、迷惑メールのフォルダも見てください。再設定のメールは10分に1回まで送れます。'}catch(e){st.textContent=safeError(e)}finally{b.disabled=false}};
$('km-pwr-save').onclick=async()=>{const st=$('km-pwr-status'),b=$('km-pwr-save'),p1=$('km-pwr-new').value,p2=$('km-pwr-new2').value;if(p1.length<8){st.textContent='パスワードは8文字以上にしてください。';return}if(p1!==p2){st.textContent='確認用のパスワードが一致しません。';return}b.disabled=true;st.textContent='変更中…';try{const j=await kmEmailFn({action:'pw_reset',token:kmPwrToken,password:p1});if(j.error)throw new Error(j.error);$('km-pwr-new').value='';$('km-pwr-new2').value='';alert('✅ パスワードを変更しました。新しいパスワードでログインしてください。');kmPwrClose()}catch(e){st.textContent=safeError(e)}finally{b.disabled=false}};
(async()=>{const tok=new URLSearchParams(location.search).get('pw_reset');if(!tok)return;try{history.replaceState(null,'',location.pathname+location.hash)}catch{}const j=await kmEmailFn({action:'pw_reset_check',token:tok}).catch(()=>({}));if(!j.ok){alert('再設定のリンクが無効か、期限（1時間）が切れています。もう一度「パスワードを忘れた方」からお試しください。');return}kmPwrToken=tok;kmPwrOpen('set')})();
// ===== 招待リンク =====
(()=>{const v=new URLSearchParams(location.search).get('invite');if(v&&/^[0-9a-f]{12}$/i.test(v)){try{localStorage.setItem('km-invite-code',v.toLowerCase())}catch{}}})();
const kmInviteCode=()=>{try{return localStorage.getItem('km-invite-code')||''}catch{return ''}};
let kmInviteOk=false;
async function kmInviteCheck(){
 const el=$('km-invite-note');if(!el)return;
 kmWaitlistShow(false);
 if(mode!=='signup'){el.style.display='none';return}
 el.style.display='block';kmInviteOk=false;kmPublicCode='';
 const code=kmInviteCode();
 if(!code)return kmPublicCheck(el,'');
 el.className='km-invite-note';el.textContent='招待リンクを確認しています…';
 try{
  let st;const r=await client.rpc('kimetomo_invite_status',{p_code:code});
  if(r.error){const {data,error}=await client.rpc('kimetomo_check_invite',{p_code:code});if(error)throw error;st=data?'ok':'used'}else st=r.data;
  kmInviteKind=st==='ok_open'?'open':'single';
  // 管理者の招待URLからは、同じスマホで1日1個まで
  if(st==='ok_open'&&kmOpenSignupToday()){kmInviteOk=false;el.className='km-invite-note bad';el.textContent='⚠️ このスマホからは、今日はもう新規登録されています。明日また試してください。';return}
  // 管理者が作り直して止めた古いURL・QRコード：先着では登録させず、順番待ちだけ（supabase/waitlist_revoked.sql）
  if(st==='revoked'){el.className='km-invite-note bad';el.textContent='⚠️ このURL・QRコードは、いまは使えません。下の順番待ちに Gmail を登録すると、招待リンクをメールでお送りします。';kmWaitlistShow(true);return}
  // 使えない招待リンクでも、先着の枠が空いていればそちらで登録できる
  if(st==='used'||st==='expired'||st==='none')return kmPublicCheck(el,'この招待リンクは使用済み・期限切れでした。');
  kmInviteOk=st==='ok'||st==='ok_open';el.className='km-invite-note '+(kmInviteOk?'ok':'bad');
  el.textContent=kmInviteOk?'✅ 招待リンクを確認しました。このまま登録できます。':st==='full'?'⚠️ 今日の新規登録の受付人数がいっぱいになりました。明日また試してください。':'⚠️ この招待リンクは使えません（使用済み・期限切れ）。招待してくれた人に新しいリンクをもらってください。';
 }catch(e){el.className='km-invite-note bad';el.textContent='招待リンクを確認できませんでした: '+safeError(e)}
}
// 招待リンクがない人：先着の枠（管理者の招待URLと共通・1日の上限あり）で登録できる（supabase/public_signup.sql）
let kmPublicCode='';
async function kmPublicCheck(el,prefix){
 const closed=()=>{el.className='km-invite-note bad';el.textContent=prefix+'🔒 キメ友は招待制です。メンバーから招待リンクをもらって、そのリンクから開いてください。';kmWaitlistShow(true)};
 el.className='km-invite-note';el.textContent='今日の受付を確認しています…';
 try{
  const {data,error}=await client.rpc('kimetomo_public_signup');if(error)throw error;
  const r=Array.isArray(data)?data[0]:data;
  if(!r||r.status==='off')return closed();
  if(r.status==='full'){el.className='km-invite-note bad';el.textContent=prefix+'⏰ 今日の新規登録の受付（先着）は終わりました。毎日 0 時にまた受付を始めます。メンバーから招待リンクをもらえば、今日でも登録できます。';kmWaitlistShow(true);return}
  if(kmOpenSignupToday()){el.className='km-invite-note bad';el.textContent='⚠️ このスマホからは、今日はもう新規登録されています。明日また試してください。';return}
  kmPublicCode=r.code||'';kmInviteKind='open';kmInviteOk=!!kmPublicCode;
  el.className='km-invite-note '+(kmInviteOk?'ok':'bad');
  el.textContent=kmInviteOk?prefix+'🌱 招待リンクがなくても、先着で登録できます（今日の受付：あと '+r.remaining+' 人）。':prefix+'登録の受付を確認できませんでした。';
 }catch(e){closed()}
}
// 受付が終わった日：メールアドレスを預かって、管理者が招待リンクを送る（supabase/waitlist.sql）
function kmWaitlistShow(on){
 let box=$('km-waitlist');
 if(!on){if(box)box.remove();return}
 if(box)return;
 const note=$('km-invite-note');if(!note)return;
 const mk=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
 box=mk('div','km-waitlist');box.id='km-waitlist';
 const shownAt=Date.now();
 const inp=mk('input');inp.type='email';inp.inputMode='email';inp.autocomplete='email';inp.placeholder='例：kimetomo@gmail.com';inp.maxLength=254;
 const btn=mk('button','ghost','📩 順番待ちに登録');btn.type='button';
 const msg=mk('p','small');msg.setAttribute('role','status');
 btn.onclick=async()=>{
  const email=inp.value.trim();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)){msg.textContent='メールアドレスを正しく入れてください。';return}
  if(!/@(gmail|googlemail)\.com$/i.test(email)){msg.textContent='Gmail（〜@gmail.com）のアドレスを入れてください。';return}
  btn.disabled=true;msg.textContent='送っています…';
  try{
   const {data,error}=await client.rpc('kimetomo_waitlist_join',{p_email:email,p_fill_ms:Date.now()-shownAt,p_hp:$('km-hp-field')?.value||'',p_code:kmInviteCode()||null});
   if(error)throw error;
   if(data==='open'){msg.textContent='受付が始まりました。このまま新規登録できます。';kmInviteCheck();return}
   if(data==='bad'){msg.textContent='メールアドレスを正しく入れてください。';btn.disabled=false;return}
   if(data==='notgmail'){msg.textContent='Gmail（〜@gmail.com）のアドレスを入れてください。';btn.disabled=false;return}
   if(data==='many'){msg.textContent='いま順番待ちがいっぱいです。日を改めて試してください。';btn.disabled=false;return}
   inp.value='';inp.disabled=true;btn.textContent='✓ 登録しました';
   msg.textContent='順番待ちに登録しました。数分以内に、このアドレスへ招待リンクをメールで送ります（kimetomo.com から届きます。迷惑メールのフォルダも見てください）。';
  }catch(e){msg.textContent='登録できませんでした: '+safeError(e);btn.disabled=false}
 };
 box.append(mk('strong','','📩 順番待ち'),mk('p','small','Gmail のアドレスを入れておくと、数分以内に招待リンクをメールで送ります。アドレスは招待を送ったらすぐ消します（送らなかった場合も 14 日で消えます）。'),inp,btn,msg);
 note.after(box);
}
let kmInviteKind='single';
const kmJstDay=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const kmOpenSignupToday=()=>{try{return localStorage.getItem('km-open-signup-day')===kmJstDay()}catch{return false}};
function kmAuthMessage(err){const m=err?.message||String(err);if(err?.code==='captcha_failed'||/captcha/i.test(m))return 'ロボットでないことの確認がうまくいきませんでした。少し待ってから、もう一度押してください。';if(err?.code==='weak_password'||/weak|pwned|leaked|easy to guess|characters long/i.test(m))return 'このパスワードは使えません。ほかのサイトで漏れたことがあるパスワードか、かんたんすぎるパスワードです。8文字以上の、ほかで使っていないパスワードにしてください。';if(mode==='signup'&&/database error saving new user/i.test(m)){kmInviteCheck();return '登録できませんでした。招待リンクが使用済み・期限切れ・今日の受付がいっぱいになったか、ユーザー名に使えない言葉が含まれています。'};if(/already registered|already exists|user already registered|duplicate/i.test(m))return 'このユーザー名はすでに使われています。別の名前を入力してください。';if(/email not confirmed/i.test(m)){console.warn('ログイン時の確認エラー:',err);return 'ログインできませんでした。ログイン画面の「ログインできない方へ」をご覧ください。';}if(/invalid login credentials/i.test(m))return 'ユーザー名またはパスワードが違います。\n・今の名前か、登録したときの名前（ログインID）で入力してください\n・ほかの人と同じ名前に変えている人は、登録したときの名前で入力してください\n・下の「🆘 ログインできない方へ」も見てください';if(/rate limit|too many requests/i.test(m))return '操作が集中しています。少し時間をおいてください。';if(/使えない言葉/.test(m))return m.replace(/。内容を変えて.*$/,'')+'。別のユーザー名にしてください。';if(/database error saving new user/i.test(m))return 'このユーザー名は使えません。別のユーザー名にしてください。';return safeError(err)}
let kmNameTimer=null,kmNameSeq=0,kmLastName='',kmLastAvailable=null,kmChecking=false;
function kmAvailabilityText(message,status){
 const el=$('km-name-availability');el.textContent=message;el.style.display=mode==='signup'?'block':'none';
 el.style.color=status==='ok'?'var(--km-success)':status==='bad'?'var(--km-danger)':'var(--km-muted)';
}
function kmResetAvailability(){
 clearTimeout(kmNameTimer);kmNameSeq++;kmLastName='';kmLastAvailable=null;kmChecking=false;
 $('auth-submit').disabled=false;
 if(mode==='signup')kmQueueUsernameCheck();else $('km-name-availability').style.display='none';
}
function kmQueueUsernameCheck(){
 clearTimeout(kmNameTimer);
 const seq=++kmNameSeq;
 const name=$('km-username').value.trim().normalize('NFC');
 kmLastName='';kmLastAvailable=null;kmChecking=false;
 if(mode!=='signup')return;
 if(!KM_USERNAME_PATTERN.test(name)){
   kmAvailabilityText(name?'ユーザー名は日本語・半角英数字3〜20文字で入力してください。':'ユーザー名を入力すると、使えるかどうかを確認します。','neutral');return;
 }
 kmChecking=true;kmAvailabilityText('ユーザー名を確認中…','neutral');
 kmNameTimer=setTimeout(async()=>{
  try{
   const {data,error}=await client.rpc('kimetomo_username_exists',{p_username:kmNormalizeUsername(name)});
   if(seq!==kmNameSeq||mode!=='signup')return;
   if(error)throw error;
   if(typeof data!=='boolean')throw Error('unexpected result');
   kmLastName=kmNormalizeUsername(name);kmLastAvailable=!data;
   kmAvailabilityText(data?'このユーザー名はすでに使われています。':'✓ このユーザー名は使用できます。',data?'bad':'ok');
  }catch(e){
   if(seq!==kmNameSeq||mode!=='signup')return;
   kmAvailabilityText('重複を確認できません。管理人に確認してください。','bad');
  }finally{if(seq===kmNameSeq)kmChecking=false;}
 },450);
}
async function kmEnsureUsernameAvailable(name){
 const normalized=kmNormalizeUsername(name);
 if(kmLastName===normalized&&kmLastAvailable===false)throw Error('このユーザー名はすでに使われています。');
 const {data,error}=await client.rpc('kimetomo_username_exists',{p_username:normalized});
 if(error||typeof data!=='boolean'){console.warn('ユーザー名の重複確認:',error);throw Error('ユーザー名を確認できませんでした。時間をおいてもう一度お試しください。');}
 if(data){kmLastName=normalized;kmLastAvailable=false;kmAvailabilityText('このユーザー名はすでに使われています。','bad');throw Error('このユーザー名はすでに使われています。');}
 kmLastName=normalized;kmLastAvailable=true;kmAvailabilityText('✓ このユーザー名は使用できます。','ok');
}
$('km-username').addEventListener('input',kmQueueUsernameCheck);
for(const [field,button] of [['km-username','auth-submit'],['password','auth-submit'],['password2','auth-submit'],['km-legacy-email','km-legacy-login'],['km-pwr-login','km-pwr-send'],['km-pwr-new','km-pwr-save'],['km-pwr-new2','km-pwr-save']]){
 $(field).addEventListener('keydown',event=>{
  if(event.key!=='Enter'||event.isComposing||event.keyCode===229)return;
  event.preventDefault();
  if(!event.repeat){
   const target=field==='password'&&$('km-legacy-email').value.trim()&&$('km-legacy-auth').style.display!=='none'&&!$('km-username').value.trim()?'km-legacy-login':button;
   $(target).click();
  }
 });
}
function authMode(m){
 mode=m;
 const signup=m==='signup';
 if(signup&&!window.kmSignupShownAt)window.kmSignupShownAt=Date.now();
 $('auth-submit').textContent=signup?'アカウントを作成':'ログインする';
 $('tab-login').className=signup?'ghost':'';
 $('tab-signup').className=signup?'':'ghost';
 $('tab-login').setAttribute('aria-pressed',String(!signup));
 $('tab-signup').setAttribute('aria-pressed',String(signup));
 $('password').autocomplete=signup?'new-password':'current-password';
 $('km-pw2-wrap').style.display=signup?'block':'none';
 $('km-forgot').hidden=signup;
 $('km-login-help').hidden=signup;
 $('km-signup-help').hidden=!signup;
 $('km-username-label').textContent=signup?'ユーザー名（ログインに使う名前・日本語や半角英数字3〜20文字）':'ユーザー名（今の名前か、登録したときの名前）';
 if(signup)$('km-last-hint').style.display='none';
 $('km-legacy-auth').style.display=!signup&&new URLSearchParams(location.search).get('legacy')==='1'?'block':'none';
 kmResetAvailability();
 kmInviteCheck();
}
let kmSubmitting=false; // 確認を待つ間に2回押しても、1回しか送らない
function kmRememberName(n){try{localStorage.setItem('km-last-username',n)}catch{}}
async function submit(){
 const username=$('km-username').value.trim(),password=$('password').value;
 note('');
 // メールアドレスが入力されたら、メールアドレスでのログインとして扱う（管理者など以前からのアカウント用）
 if(mode==='login'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username)){
  if(!password){note('パスワードを入力してください。','error');return}
  if(!kmCaptcha.ready()){note(kmCaptcha.message(),'error');return}
  busy('auth-submit',true);
  try{const {data,error}=await client.auth.signInWithPassword({email:username,password,options:{captchaToken:kmCaptcha.token()}});if(error)throw error;if(data?.user)await sync(data.user);if(current)note('ログインしました','success')}
  catch(e){note(kmAuthMessage(e),'error')}finally{busy('auth-submit',false);kmCaptcha.reset()}
  return;
 }
 if(mode==='login'&&(!username||username.length>60)){note('ユーザー名（今の名前か、登録したときの名前）を入力してください。','error');return}
 if(mode==='signup'&&!KM_USERNAME_PATTERN.test(username.normalize('NFC'))){note('ユーザー名は日本語・半角英数字3〜20文字で入力してください（空白・記号不可）。','error');return}
 if(password.length<8){note('パスワードは8文字以上にしてください。','error');return}
 if(mode==='signup'){try{const {data:taken}=await client.rpc('kimetomo_name_taken',{p_name:username.normalize('NFC')});if(taken===true){note('この名前は、ほかの人が名前として使っています。別のユーザー名にしてください。','error');return}}catch{}}
 if(mode==='signup'){const ng=window.kmNgHit?.(username)||window.kmMinorHit?.(username);if(ng){note('このユーザー名には使えない言葉（「'+ng+'」）が含まれています。別のユーザー名にしてください。','error');return}}
 if(mode==='signup'){try{const {data:impOk}=await client.rpc('kimetomo_imp_name_ok',{p_name:username});if(impOk===false){note('管理者になりすます事はできません。','error');return}}catch{}}
 if(mode==='signup'&&!kmInviteOk){note(kmInviteCode()?'この招待リンクは使えません。招待してくれた人に新しいリンクをもらってください。':'キメ友は招待制です。メンバーから招待リンクをもらってください。','error');kmInviteCheck();return}
 if(mode==='signup'&&password!==$('password2').value){note('確認用のパスワードが一致しません。もう一度入力してください。','error');return}
 if(!kmCaptcha.ready()){note(kmCaptcha.message(),'error');return}
 const email=mode==='login'?await kmLoginEmail(username):await kmUsernameEmail(username);
 busy('auth-submit',true);
 try{
  if(mode==='signup'){
   // Supabase Auth のメールアドレス一意制約によって、同じユーザー名の重複を防止。
   // 登録時の名前はログインIDとは独立した表示名として扱う。
   await kmEnsureUsernameAvailable(username);
   const display_name=username;
   const {data,error}=await client.auth.signUp({email,password,options:{data:{display_name,username:kmNormalizeUsername(username),invite_code:kmPublicCode||kmInviteCode(),km_form:'v1',km_fill_ms:Date.now()-(window.kmSignupShownAt||0),km_hp:$('km-hp-field')?.value||''},captchaToken:kmCaptcha.token()}});
   if(error)throw error;
   if(data?.session?.user){kmRememberName(username);try{localStorage.removeItem('km-invite-code');if(kmInviteKind==='open')localStorage.setItem('km-open-signup-day',kmJstDay())}catch{}await sync(data.session.user);note('登録が完了しました。キメ友SNSへようこそ！','success');}
   else {console.warn('登録後にログインセッションを取得できませんでした');note('登録後の自動ログインができませんでした。ログイン画面からお試しください。入れない場合は、ログイン画面の「ログインできない方へ」をご覧ください。','error');}
  }else{
   const {data,error}=await client.auth.signInWithPassword({email,password,options:{captchaToken:kmCaptcha.token()}});
   if(error)throw error;
   if(data?.user){kmRememberName(data.user.user_metadata?.username||username);await sync(data.user);}
   if(current)note('ログインしました','success');
  }
 }catch(e){note(kmAuthMessage(e),'error')}
 finally{busy('auth-submit',false);kmCaptcha.reset()}
}
$('km-legacy-login').onclick=async()=>{
 const email=$('km-legacy-email').value.trim(),password=$('password').value;
 if(!email||!password){note('登録済みメールアドレスとパスワードを入力してください。','error');return}
 if(!kmCaptcha.ready()){note(kmCaptcha.message(),'error');return}
 busy('km-legacy-login',true);note('');
 try{const {data,error}=await client.auth.signInWithPassword({email,password,options:{captchaToken:kmCaptcha.token()}});if(error)throw error;if(data?.user)await sync(data.user);if(current)note('ログインしました','success')}
 catch(e){note(kmAuthMessage(e),'error')}finally{busy('km-legacy-login',false);kmCaptcha.reset()}
};

// 公開プロフィールと非公開Storageの写真を安全に読み込む（メールは取得しない）
async function kmReadAuthorRows(userIds){
  const profiles=new Map();
  if(!userIds.length)return profiles;
  // 端末に覚えている人（3時間以内）はそのまま使い、知らない人の分だけ Supabase に聞く（js/device-cache.js）
  const {hit,miss}=window.kmDC?window.kmDC.authors.read(userIds):{hit:new Map(),miss:[...new Set(userIds)]};
  for(const [id,c] of hit)if(!c.x)profiles.set(id,{name:c.n,path:c.p||null});
  if(miss.length){
  const got=new Map();
  // IDをまとめて聞くとURLが長すぎて失敗するので、200人ずつに分ける
  const publicRows={data:[],error:null},photoRows={data:[],error:null};
  for(let i=0;i<miss.length;i+=200){
    const part=miss.slice(i,i+200);
    const [a,b]=await Promise.all([
      client.from('circle_profiles').select('user_id,display_name').in('user_id',part),
      client.from('kimetomo_user_profiles').select('user_id,display_name,avatar_path').in('user_id',part)
    ]);
    publicRows.data.push(...(a.data||[]));photoRows.data.push(...(b.data||[]));
    if(a.error)publicRows.error=a.error;if(b.error)photoRows.error=b.error;
  }
  if(publicRows.error)console.warn('表示名の取得:',publicRows.error.message);
  for(const p of publicRows.data||[])got.set(p.user_id,{name:p.display_name||'メンバー',path:null});
  if(photoRows.error)console.warn('公開プロフィールの取得:',photoRows.error.message);
  for(const p of photoRows.data||[]){
    const old=got.get(p.user_id)||{name:'メンバー',path:null};
    got.set(p.user_id,{name:p.display_name||old.name,path:p.avatar_path||null});
  }
  for(const [id,p] of got)profiles.set(id,p);
  // 両方うまく読めたときだけ覚える（見つからなかった人も「いない」と覚えて、何度も聞かない）
  if(!publicRows.error&&!photoRows.error)window.kmDC?.authors.write(miss.map(id=>{const p=got.get(id);return [id,p?{n:p.name,p:p.path}:{x:1}]}));
  }
  return profiles;
}
const timelineReadAuthors=kmReadAuthorRows;
let kmCloseProfile=null;
function kmCloseMemberProfile(){kmCloseProfile?.()}
async function kmOpenMemberProfile(userId,initialProfile,admin){
  if(!current||!userId)return;
  if(userId===current.id){
    kmCloseMemberProfile();
    window.kmActiveTab='profile';
    window.kmSetNavReady(true);
    const url=new URL(location.href);url.searchParams.set('tab','profile');
    history.replaceState(null,'',url.pathname+url.search+url.hash);
    await loadMyProfile();
    document.getElementById('my-profile')?.scrollIntoView({behavior:'smooth',block:'start'});
    return;
  }
  kmCloseMemberProfile();
  const overlay=document.createElement('div');overlay.className='km-profile-overlay';
  overlay.setAttribute('role','presentation');
  const card=document.createElement('section');card.className='km-profile-card';
  card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');card.setAttribute('aria-label','メンバープロフィール');
  const top=document.createElement('div');top.className='km-profile-top';
  const heading=document.createElement('h2');heading.textContent='プロフィール';
  const close=document.createElement('button');close.type='button';close.className='ghost';close.textContent='閉じる';
  close.onclick=kmCloseMemberProfile;top.append(heading,close);
  const avatarRow=document.createElement('div');avatarRow.style.cssText='display:flex;align-items:center;gap:14px;margin:15px 0';
  const avatar=timelineMakeAvatar(initialProfile);avatar.className='km-profile-large-avatar';
  const labels=document.createElement('div');
  const name=document.createElement('strong');name.textContent=initialProfile?.name||'メンバー';
  labels.append(name);if(admin)labels.append(kmBadgeLine(kimetomoCrown()));const avatarWrap=document.createElement('span');avatarWrap.className='km-presence-wrap'+(window.kmRingClass?window.kmRingClass(userId,admin):(admin?' km-admin-ring':''));avatarWrap.dataset.kmPresence=userId;avatarWrap.append(avatar);avatarRow.append(avatarWrap,labels);
  const bio=document.createElement('p');bio.className='km-profile-bio';bio.textContent='読み込み中…';
  const dmButton=document.createElement('button');dmButton.type='button';dmButton.className='full';
  dmButton.textContent='✉ 個人チャットを送る';
  dmButton.style.cssText='width:100%;margin:12px 0 3px;min-height:44px';
  dmButton.onclick=()=>{window.location.href='./dm.html?to='+encodeURIComponent(userId)};
  const inviteButton=window.kmIsAdmin?document.createElement('button'):null;
  if(inviteButton){
    inviteButton.type='button';inviteButton.className='ghost full';
    inviteButton.textContent='投稿の案内をDMで送る';
    inviteButton.style.cssText='width:100%;margin:8px 0 0;min-height:44px';
    inviteButton.onclick=()=>{window.location.href='./dm.html?to='+encodeURIComponent(userId)+'&draft=post-invite'};
  }
  const blockButton=document.createElement('button');blockButton.type='button';blockButton.className='ghost';blockButton.style.cssText='width:100%;margin:8px 0 0;min-height:44px';
  const paintBlock=()=>{const on=kmBlocked.has(userId);blockButton.textContent=on?'ブロックを解除する':'🚫 ブロックする';blockButton.className=on?'ghost':'danger'};paintBlock();
  blockButton.onclick=async()=>{const on=kmBlocked.has(userId);const who=name.textContent.replace(/管理者$/,'')||'このメンバー';
    if(!confirm(on?who+'さんのブロックを解除しますか？':who+'さんをブロックしますか？\nブロックすると、この人の投稿・コメント・チャットがあなたの画面に表示されなくなり、この人からの通知も届かなくなります。相手には知らされません。'))return;
    blockButton.disabled=true;
    window.kmDC?.mine.forget('blocks');const r=on?await client.from('user_blocks').delete().eq('blocker_id',current.id).eq('blocked_id',userId):await client.from('user_blocks').insert({blocker_id:current.id,blocked_id:userId});
    blockButton.disabled=false;
    if(r.error&&r.error.code!=='23505'){alert('操作できませんでした: '+safeError(r.error));return}
    await kmLoadBlocks();paintBlock();loadTimeline();loadChat();};
  const muteButton=window.kmMuteButton?.(userId,()=>name.textContent.replace(/管理者$/,''));if(muteButton)muteButton.style.cssText='width:100%;margin:8px 0 0;min-height:44px';
  const reportButton=userId!==current?.id&&!window.kmIsAdmin&&window.kmReportButton?window.kmReportButton(()=>({kind:'user',id:userId,userId,who:name.textContent.replace(/管理者$/,'')})):null;if(reportButton){reportButton.textContent='🚩 このメンバーを通報する';reportButton.style.cssText='width:100%;margin:10px 0 0;min-height:40px'}
  window.kmAfterReportBlock=async()=>{await kmLoadBlocks();paintBlock()};
  card.append(top,avatarRow,bio,dmButton,...(inviteButton?[inviteButton]:[]),...(muteButton?[muteButton]:[]),blockButton,...(reportButton?[reportButton]:[]));overlay.append(card);document.body.append(overlay);
  const origin=document.activeElement;
  kmCloseProfile=window.kmCloseControl(()=>{
    overlay.remove();kmCloseProfile=null;
    origin?.focus?.({preventScroll:true});
  });
  overlay.addEventListener('click',event=>{if(event.target===overlay)kmCloseMemberProfile()});
  close.focus();
  window.kmProfileSupport?.(client,userId,admin,bio);
  try{
    let {data,error}=await kmWithGender(await client.from('kimetomo_user_profiles')
      .select('display_name,bio,avatar_path,age_range,gender_hidden,prefecture').eq('user_id',userId).maybeSingle(),userId);
    if(error&&/gender_hidden|prefecture/.test(error.message||''))({data,error}=await client.from('kimetomo_user_profiles').select('display_name,bio,avatar_path,gender,age_range').eq('user_id',userId).maybeSingle());
    if(error&&/gender|age_range/.test(error.message||''))({data,error}=await client.from('kimetomo_user_profiles').select('display_name,bio,avatar_path').eq('user_id',userId).maybeSingle());
    if(error)throw error;
    if(!overlay.isConnected)return;
    if(data?.display_name)window.kmDC?.authors.write([[userId,{n:data.display_name,p:data.avatar_path||null}]]);
    const shownName=data?.display_name||initialProfile?.name||'メンバー';
    name.textContent=shownName;bio.textContent=data?.bio?.trim()||'自己紹介はまだ設定されていません。';
    const kmG=data?.gender_hidden?'':(data?.gender||'');window.kmGenderSet?.(userId,kmG);window.kmPrefSet?.(userId,data?.prefecture||'');if(data?.prefecture){const pf=document.createElement('span');pf.className='km-pref';pf.textContent='＠'+data.prefecture;name.append(pf)}const g=window.kmGenderBadge?.(kmG);if(g)name.append(g);
    const tags=window.kmProfileTags?.(data)||[];if(tags.length){const t=document.createElement('p');t.className='km-tags';t.append(...tags);bio.before(t)}
    if(data?.avatar_path){
      try{const url=await getAvatarUrl(data.avatar_path);
        if(url&&overlay.isConnected){const img=document.createElement('img');img.className='km-profile-large-avatar';img.alt=shownName+'のプロフィール写真';img.src=url;img.onerror=()=>{img.replaceWith(avatar)};avatar.replaceWith(img)}
      }catch(err){console.warn('プロフィール画像の取得失敗',err)}
    }
  }catch(err){if(overlay.isConnected)bio.textContent='プロフィールを読み込めません: '+safeError(err)}
}
function timelineMakeAvatar(profile){
  const name=profile?.name||'メンバー';
  const fallback=document.createElement('span');fallback.className='timeline-profile-avatar';fallback.textContent=name.slice(0,1)||'友';
  if(!profile?.path)return fallback;
  const img=document.createElement('img');img.className='timeline-profile-avatar';img.alt=name+'のプロフィール写真';
  kmPaintSmallAvatar(img,profile.path,()=>img.replaceWith(fallback));
  return img;
}


// 管理者（王冠）の一覧を読む
async function kimetomoFetchAdmins(api){return kmFetchAdminsOnly(api)}
let kmAdminPending=null;
async function kmFetchAdminsOnly(api){
  if(window.kmAdminCache&&Date.now()-window.kmAdminCache.at<300000)return window.kmAdminCache.set;
  // 管理人はめったに変わらないので、端末に1時間覚えておく（js/device-cache.js）
  const saved=window.kmDC?.get('admins',3600e3);if(saved){const set=new Set(saved);window.kmAdminCache={at:Date.now(),set};return set}
  const uid=current?.id;
  if(kmAdminPending&&kmAdminPending.uid===uid)return kmAdminPending.promise;
  const pending={uid};
  kmAdminPending=pending;
  pending.promise=(async()=>{
    try{
      const {data,error}=await api.rpc('kimetomo_admin_badges');
      if(error)throw error;
      const set=new Set((data||[]).map(x=>x.user_id));
      if(current?.id===uid){
        window.kmAdminCache={at:Date.now(),set};
        window.kmDC?.set('admins',[...set]);
      }
      return set;
    }catch(e){console.warn('王冠の表示情報を取得できません:',e.message);return new Set()}
    finally{if(kmAdminPending===pending)kmAdminPending=null}
  })();
  return pending.promise;
}
// 👑 管理者のアイコンを金色の輪にするため。すでに読み込んだ管理人の一覧（メモリか端末の1時間分）だけを見る
function kmIsAdminId(id){if(!id)return false;let s=window.kmAdminCache?.set;if(!s){const v=window.kmDC?.get('admins',3600e3);s=v?new Set(v):null}return !!s?.has(id)}
function kimetomoCrown(){
  const crown=document.createElement('span');crown.className='kimetomo-crown';
  const icon=document.createElement('span');icon.className='kimetomo-crown-icon';icon.textContent='👑';
  const label=document.createElement('span');label.className='kimetomo-crown-label';label.textContent='開発者&管理者';
  crown.append(icon,label);crown.title='キメ友SNS 開発者&管理者';crown.setAttribute('aria-label','開発者&管理者');return crown;
}
// 👑 管理者なら王冠、マネージャー（js/manager.js）ならシルバーの印（名前の下に出す）。どちらでもなければ null
// 印は名前の下に出すため、1行分の箱（.km-badge-line）に入れて返す
function kmBadgeLine(b){const w=document.createElement('span');w.className='km-badge-line';w.append(b);return w}
function kimetomoBadge(id,admins){if(admins?.has(id))return kmBadgeLine(kimetomoCrown());if(window.kmManagers?.has(id)&&window.kmManagerBadge)return kmBadgeLine(window.kmManagerBadge());return null}

// 投稿に対するコメント・返信と絵文字（HTMLはtextContentで安全に表示）
const kmEmojis=['❤️','😂','😮','😢','🔥','👏'];
function kmBtn(text,handler,extraClass='ghost'){
  const b=document.createElement('button');b.type='button';b.className=extraClass;b.textContent=text;b.onclick=handler;return b;
}
/* 管理者が他の人の投稿・コメントを消すときは、理由を選んでもらい、書いた人に自動でDMする */
const KM_DEL_REASONS=['18歳未満の方の利用や、出会いの募集は禁止です','違法な取引や勧誘につながる書き込みは禁止です','他の人への嫌がらせ・悪口は禁止です','個人情報（本名・住所・連絡先など）の書き込みは禁止です','宣伝・スパムは禁止です'];
function kmAskDeleteReason(kind){
  const list=KM_DEL_REASONS.map((r,i)=>(i+1)+'. '+r).join('\n');
  const a=prompt('【管理者】この'+kind+'を削除して、書いた人に理由をDMで送ります。'+(kind==='投稿'?'\n（この投稿についたコメントもすべて消えます）':'')+'\n\n理由の番号を入れるか、理由を直接書いてください。\n\n'+list,'1');
  if(a===null)return null;
  const t=a.trim(),n=Number(t);
  if(Number.isInteger(n)&&n>=1&&n<=KM_DEL_REASONS.length)return KM_DEL_REASONS[n-1];
  if(!t){alert('理由を入れてください。削除はしていません。');return null}
  return t.slice(0,200);
}
function kmConfirmDeletion(kind,byAdmin,anonymous){
  if(byAdmin&&!anonymous)return kmAskDeleteReason(kind);
  const replies=kind==='コメント'?'（返信も削除されます）':'';
  const notice=byAdmin&&anonymous?'\n匿名のため、理由のDMは送りません。':'';
  return confirm('この'+kind+'を削除しますか？'+replies+notice)?'':null;
}
function kmDeletionNotice(byAdmin,anonymous,userId,kind,reason,text){
  if(!byAdmin)return '';
  if(anonymous)return '削除しました。匿名のため、理由のDMは送っていません。';
  return kmNotifyDeleted(userId,kind,reason,text);
}
async function kmNotifyDeleted(userId,kind,reason,text){
  if(!userId||userId===current?.id)return '';
  try{
    const [user_a,user_b]=[current.id,userId].sort();
    let {data,error}=await client.from('kimetomo_direct_conversations').select('id').eq('user_a',user_a).eq('user_b',user_b).maybeSingle();
    if(error)throw error;
    if(!data){const c=await client.from('kimetomo_direct_conversations').insert({user_a,user_b}).select('id').single();
      if(c.error){if(c.error.code!=='23505')throw c.error;const again=await client.from('kimetomo_direct_conversations').select('id').eq('user_a',user_a).eq('user_b',user_b).single();if(again.error)throw again.error;data=again.data}else data=c.data}
    const head='【キメ友運営より】\nあなたの'+kind+'を、ルール違反のため削除しました。\n\n理由：'+reason;
    const tail='\n\nルールを守ってご利用ください。ご質問は、このDMに返信してください。';
    const raw=(text||'').replace(/\s+/g,' ').trim(),quote=raw?'\n\n削除した'+kind+'：「'+raw.slice(0,60)+(raw.length>60?'…':'')+'」':'';
    // 引用部分に送れない言葉が含まれていたら、引用なしで送り直す
    let m=await client.from('kimetomo_direct_messages').insert({conversation_id:data.id,sender_id:current.id,body:head+quote+tail});
    if(m.error&&quote)m=await client.from('kimetomo_direct_messages').insert({conversation_id:data.id,sender_id:current.id,body:head+tail});
    if(m.error)throw m.error;
    return '削除して、書いた人に理由をDMで送りました。';
  }catch(e){return '削除はしましたが、理由のDMを送れませんでした: '+safeError(e)}
}
// 投稿 ID の検索条件と関連行の件数を分け、API の一度の取得上限で行が欠けるのを防ぐ。
async function kmReadTimelineRows(table,columns,ids,order){
  const rows=[],batchSize=100,pageSize=500;
  for(let i=0;i<ids.length;i+=batchSize){
    const batch=ids.slice(i,i+batchSize);
    for(let offset=0;;offset+=pageSize){
      let query=client.from(table).select(columns).in('post_id',batch);
      for(const column of order)query=query.order(column,{ascending:true});
      const {data,error}=await query.range(offset,offset+pageSize-1);
      if(error)return {data:[],error};
      rows.push(...(data||[]));
      if(!data||data.length<pageSize)break;
    }
  }
  return {data:rows,error:null};
}
window.kmReadTimelineRows=kmReadTimelineRows;
const kmReadTimelineComments=ids=>kmReadTimelineRows('kimetomo_timeline_comments','id,post_id,parent_id,author_id,body,created_at',ids,['created_at','id']);
function kmGroupTimelineRows(rows){
  const grouped=new Map();
  for(const row of rows){
    const id=String(row.post_id);
    if(!grouped.has(id))grouped.set(id,[]);
    grouped.get(id).push(row);
  }
  return grouped;
}
async function kmRenderDiscussion(post,card,comments,reactions,profiles,adminIds){
  // コメントを書いた・消したときは、タイムライン全体ではなく、この投稿のコメントだけ読み直す（匿名の相談は今まで通り全体）
  async function kmReloadDiscussion(){
    if(post.anonymous)return loadTimeline();
    try{
      const {data,error}=await kmReadTimelineComments([post.id]);
      if(error)throw error;
      const need=[...new Set((data||[]).map(c=>c.author_id))].filter(id=>!profiles.has(id));
      if(need.length){const more=await timelineReadAuthors(need);for(const [k,v] of more)profiles.set(k,v)}
      await window.kmCommentReactLoad?.([post.id]);
      reactionPicker.remove();area.remove();
      await kmRenderDiscussion(post,card,data||[],reactions,profiles,adminIds);
      card.querySelector('.km-comment-area')?.classList.remove('hide');card.querySelector('.km-comment-toggle')?.setAttribute('aria-expanded','true');
    }catch(e){console.warn('コメントの読み直し',e);await loadTimeline()}
  }
  const area=document.createElement('div');area.className='km-comment-area hide';
  const reactionPicker=document.createElement('div');reactionPicker.className='km-reaction-picker';
  let pickerOpen=false;function refreshEmoji(pop){const keep=reactionPicker.querySelector('.km-comment-toggle');reactionPicker.replaceChildren();if(keep)reactionPicker.append(keep);
    // ❤️ はいつも表示して1タップで付けられる。ほかの絵文字は押されたものだけ並べ、「😊＋」で全部を開いて選べる（数は1以上のときだけ表示）
    for(const emoji of kmEmojis){
      const matching=reactions.filter(r=>r.post_id===post.id&&r.emoji===emoji);
      const mine=matching.some(r=>r.user_id===current?.id);if(!matching.length&&!pickerOpen&&emoji!=='❤️')continue;
      const b=kmBtn('',async()=>{
        b.disabled=true;
        try{
          const q=mine?await client.from('kimetomo_timeline_reactions').delete().eq('post_id',post.id).eq('user_id',current.id).eq('emoji',emoji):await client.from('kimetomo_timeline_reactions').upsert({post_id:post.id,user_id:current.id,emoji},{onConflict:'post_id,user_id,emoji'});
          if(q.error)throw q.error;
          if(!mine)kmReadNoticesForPost(post.id);
          // タイムライン全体は読み直さず、この投稿のリアクションだけ書き換える（通信量を減らす）
          if(mine){for(let i=reactions.length-1;i>=0;i--){const r=reactions[i];if(r.post_id===post.id&&r.user_id===current.id&&r.emoji===emoji)reactions.splice(i,1)}}
          else reactions.push({post_id:post.id,user_id:current.id,emoji});
          pickerOpen=false;refreshEmoji(mine?null:emoji); // 付けたときは、その絵文字をぽんっと弾ませる（js/tap.js）
        }catch(e){kmTimelineActionError('リアクションに失敗: '+safeError(e));b.disabled=false}
      },'km-react'+(mine?' mine':''));
      const ic=document.createElement('span');ic.textContent=emoji;b.append(ic);if(pop===emoji&&mine)window.kmPop?.(ic);
      if(matching.length){const n=document.createElement('span');n.className='km-react-n';n.textContent=matching.length;b.append(n)}
      b.setAttribute('aria-label',emoji+(mine?'を取り消す':'を付ける')+(matching.length?'（'+matching.length+'人）':''));
      reactionPicker.append(b);
    }
    const more=kmBtn(pickerOpen?'✕':'😊＋',()=>{pickerOpen=!pickerOpen;refreshEmoji()},'km-react km-react-more');
    more.setAttribute('aria-label',pickerOpen?'絵文字を閉じる':'絵文字を付ける');more.setAttribute('aria-expanded',String(pickerOpen));
    reactionPicker.append(more);
  }
  refreshEmoji();
  const list=document.createElement('div');
  const unblocked=comments.filter(c=>!kmBlocked.has(c.author_id));
  const visibleParents=new Set(unblocked.filter(c=>!c.parent_id).map(c=>c.id));
  const postComments=unblocked.filter(c=>!c.parent_id||visibleParents.has(c.parent_id));
  const childrenByParent=new Map();
  for(const c of postComments){
    if(!c.parent_id)continue;
    if(!childrenByParent.has(c.parent_id))childrenByParent.set(c.parent_id,[]);
    childrenByParent.get(c.parent_id).push(c);
  }
  // 「コメントを受け付けない」投稿は、投稿した本人だけコメントできる
  const closed=!!post.comments_off&&post.author_id!==current.id;
  // 自分の匿名の相談には、名前を出さずにコメントする
  const anonMe=!!post.anonymous&&!!window.kmAnon?.mine.has(post.id);
  async function removeComment(c){const anonymous=!!post.anonymous&&(!window.kmAnon?.carrier||c.author_id===window.kmAnon.carrier);const mine=anonymous&&window.kmAnon?.mine.has(c.id);const byAdmin=c.author_id!==current.id&&!mine;const reason=kmConfirmDeletion('コメント',byAdmin,anonymous);if(reason===null)return;const q=await client.from('kimetomo_timeline_comments').delete().eq('id',c.id).match(adminIds.has(current.id)?{}:{author_id:current.id});if(q.error){kmTimelineActionError('コメントを削除できません: '+safeError(q.error));return}const done=await kmDeletionNotice(byAdmin,anonymous,c.author_id,'コメント',reason,c.body);await kmReloadDiscussion();if(done)timelineStatus(done)}
  function addComment(c,depth,top){
    const item=document.createElement('div');item.className='km-comment'+(depth?' reply':'');
    item.id='km-comment-'+c.id;
    const head=document.createElement('div');head.className='km-comment-head';
    const anonC=!!post.anonymous&&!!window.kmAnon?.carrier&&c.author_id===window.kmAnon.carrier;const name=document.createElement('strong');name.style.fontSize='13px';name.textContent=anonC?'🌷 相談した人':(profiles.get(c.author_id)?.name||'メンバー');if(!anonC)name.dataset.kmUid=c.author_id;const nameBtn=document.createElement('button');nameBtn.type='button';nameBtn.className='km-comment-author';nameBtn.title='プロフィールを見る';nameBtn.setAttribute('aria-label',name.textContent+'のプロフィールを開く');nameBtn.append(name);nameBtn.onclick=()=>{if(!anonC)kmOpenMemberProfile(c.author_id,profiles.get(c.author_id)||{name:name.textContent},adminIds.has(c.author_id))};head.append(nameBtn);
    if(!anonC){const kmB=kimetomoBadge(c.author_id,adminIds);if(kmB){/* 名前と印を縦に並べる箱 */const col=document.createElement('span');col.className='km-name-col';nameBtn.replaceWith(col);col.append(nameBtn,kmB)}}
    // 名前の左にプロフィール写真（匿名の相談は 🌷。押すとプロフィール）
    {let av;if(anonC){av=document.createElement('span');av.className='timeline-profile-avatar';av.textContent='🌷'}else av=timelineMakeAvatar(profiles.get(c.author_id)||{name:name.textContent});av.classList.add('km-comment-avatar');av.setAttribute('aria-hidden','true');if(!anonC)av.onclick=()=>nameBtn.click();head.prepend(av)}
    if(anonC&&window.kmAnon.authors.get(c.id)){const w=document.createElement('span');w.className='small km-post-women';w.textContent='👑 '+window.kmAnon.authors.get(c.id);head.append(w)}
    const stamp=document.createElement('span');stamp.className='small';stamp.textContent=kmTimeAgo(c.created_at);stamp.title=new Date(c.created_at).toLocaleString('ja-JP');head.append(stamp);
    const body=document.createElement('div');body.className='km-comment-body';kmLinkify(body,c.body);
    const actions=document.createElement('div');actions.className='km-comment-actions';
    // 返信にも「返信する」。段は 1 段のまま（いちばん上のコメントの下に並べる）、書き始めに「@名前 」を入れ、相手にも通知（supabase/comment_reply_to.sql）
    if(!closed)actions.append(kmBtn('返信する',()=>depth===0?makeForm(c.id,item):makeForm(top,item,{id:c.id,name:name.textContent}), 'ghost'));
    if(anonC&&window.kmAnon.mine.has(c.id)&&!adminIds.has(current.id))actions.append(kmBtn('削除',async()=>{if(!confirm('このコメントを削除しますか？（返信も削除されます）'))return;const {error}=await client.rpc('kimetomo_anon_delete',{p_kind:'comment',p_id:c.id});if(error){kmTimelineActionError('コメントを削除できません: '+safeError(error));return}await loadTimeline()},'ghost'));
    if(c.author_id===current.id||adminIds.has(current.id))actions.append(kmBtn(c.author_id===current.id||(anonC&&window.kmAnon.mine.has(c.id))?'削除':'🛡 削除',()=>removeComment(c),'ghost'));
    else if(window.kmReportButton&&!(anonC&&window.kmAnon.mine.has(c.id)))actions.append(window.kmReportButton({kind:'comment',id:c.id,userId:anonC?null:c.author_id,who:anonC?null:(profiles.get(c.author_id)?.name||null)}));
    window.kmCommentReactUI?.(c,post,actions,kmReadNoticesForPost); // 💬 コメント・返信へのリアクション（js/comment-reactions.js）
    item.append(head,body,actions);list.append(item);
    if(depth===0)for(const child of childrenByParent.get(c.id)||[])addComment(child,1,c.id);
  }
  function makeForm(parentId,mount,replyTo){
    const previous=mount.querySelector('.km-comment-form');if(previous){previous.remove();return}
    const wrap=document.createElement('div');wrap.className='km-comment-form';
    const input=document.createElement('textarea');input.rows=2;input.maxLength=500;input.placeholder=anonMe?'名前を出さずに書きます（「🌷 相談した人」と出ます）':parentId?'返信を書く（500文字まで）':'コメントを書く（500文字まで）';
    const send=kmBtn('送信',async()=>{
      const body=input.value.trim();if(!body){kmTimelineActionError('コメントを入力してください');return}
      if(!window.kmWarnOk?.(body,current.id))return;
      send.disabled=true;try{const {error}=anonMe?await client.rpc('kimetomo_anon_comment',{p_post:post.id,p_parent:parentId,p_body:body}):await client.from('kimetomo_timeline_comments').insert({post_id:post.id,parent_id:parentId,author_id:current.id,body,...(replyTo?{reply_to_id:replyTo.id}:{})});if(error)throw error;kmReadNoticesForPost(post.id);await kmReloadDiscussion()}catch(e){kmTimelineActionError('コメントの送信に失敗: '+safeError(e));send.disabled=false}
    });wrap.append(input,send);mount.append(wrap);
    if(replyTo){input.value='@'+replyTo.name+' ';input.focus();input.setSelectionRange(input.value.length,input.value.length)}else input.focus();
  }
  for(const c of postComments.filter(c=>!c.parent_id))addComment(c,0);
  if(!postComments.length&&!post.comments_off){const p=document.createElement('p');p.className='small';p.textContent='まだコメントがありません';list.append(p)}
  area.append(list);
  if(post.comments_off){const p=document.createElement('p');p.className='small km-comments-off-note';p.textContent=closed?'🔕 この投稿はコメントを受け付けていません（リアクションはできます）':'🔕 コメントを受け付けない投稿です（あなただけコメントできます）';area.append(p)}
  if(!closed)makeForm(null,area);
  const toggle=kmBtn((post.comments_off?'🔕 ':'💬 ')+postComments.length,()=>{area.classList.toggle('hide');toggle.setAttribute('aria-expanded',String(!area.classList.contains('hide')))});
  toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-label','コメント一覧を開閉');
  const kmActs=card.querySelector('.timeline-actions');kmActs.before(reactionPicker);toggle.classList.add('km-react','km-comment-toggle');reactionPicker.prepend(toggle);
  card.append(area);
}
// 自分の投稿を直す（本文だけ。サーバー側で本文以外は変えられない：supabase/post_edit_expire.sql）
function kmEditPost(post,bodyEl,btn){
  const card=bodyEl.closest('.timeline-post')||bodyEl.parentElement;if(card.querySelector('.km-post-editor'))return;
  const wrap=document.createElement('div');wrap.className='km-post-editor km-comment-form';
  const input=document.createElement('textarea');input.maxLength=1000;input.rows=Math.min(10,Math.max(3,post.body.split('\n').length+1));input.value=post.body;
  const row=document.createElement('div');row.className='km-compose-actions';
  const cancel=kmBtn('やめる',()=>{wrap.remove();bodyEl.classList.remove('hide');bodyEl.parentElement?.querySelector(':scope > .km-readmore')?.classList.remove('hide');btn.disabled=false},'ghost');
  const save=kmBtn('保存する',async()=>{
    const text=input.value.trim();if(!text){kmTimelineActionError('本文を入力してください');return}
    if(text===post.body.trim()){cancel.click();return}
    if(!window.kmWarnOk?.(text,current.id))return;
    save.disabled=true;try{const {data,error}=await client.from('kimetomo_timeline_posts').update({body:text}).eq('id',post.id).eq('author_id',current.id).select('id');if(error)throw error;if(!data?.length)throw Error('この投稿は直せませんでした');await loadTimeline();timelineStatus('投稿を直しました')}catch(e){kmTimelineActionError('直せませんでした: '+safeError(e));save.disabled=false}
  });
  row.append(cancel,save);wrap.append(input,row);bodyEl.classList.add('hide');bodyEl.parentElement.querySelector(':scope > .km-readmore')?.classList.add('hide');bodyEl.after(wrap);btn.disabled=true;input.focus();
}
// タイムライン（テーブルとRLSは同梱SQLで作成）
const KM_TIMELINE_PAGE=20;
let timelineLoading=false,kmTimelineCursor=null;
const timelineStatus=message=>{$('timeline-status').textContent=message||''};
let kmActionErrorTimer=null;
function kmTimelineActionError(message){
 const box=$('km-timeline-action-error');
 clearTimeout(kmActionErrorTimer);
 box.classList.remove('hide');box.textContent=message;
 kmActionErrorTimer=setTimeout(()=>{box.classList.add('hide');box.textContent=''},7000);
}
window.kmTimelineActionError=kmTimelineActionError;
function kmConfirmTimelineRefresh(){
 const drafts=$('timeline-feed')?.querySelectorAll('textarea,input[type="text"]')||[];
 return ![...drafts].some(input=>input.value.trim())||confirm('入力中の内容が消えますが、更新しますか？');
}
window.kmConfirmTimelineRefresh=kmConfirmTimelineRefresh;
let kmTimelineP=null,kmTimelineAgain=false,kmTimelineVisibility=null;
// 古いページを足している間に通常の更新が来たら、そのページを読み終えてから最新分を読む。
function loadTimeline({older=false,visibility}={}){
  if(!client||!current)return Promise.resolve();
  if(visibility)kmTimelineVisibility=visibility;
  if(kmTimelineP){if(!older)kmTimelineAgain=true;return kmTimelineP}
  kmTimelineP=(async()=>{
    try{
      await loadTimelineOnce(older);
      while(kmTimelineAgain&&current){
        kmTimelineAgain=false;
        await loadTimelineOnce(false);
      }
    }finally{kmTimelineP=null;kmTimelineAgain=false;kmTimelineVisibility=null}
  })();
  return kmTimelineP;
}
async function kmTimelinePage(cursor){
  // 固定投稿は先頭ページだけで並べ替え、続きは通常の日時順で取得する。
  let query=client.from(cursor?'kimetomo_timeline_posts':'kimetomo_timeline_feed').select('*');
  if(!cursor)query=query.order('is_pinned',{ascending:false});
  if(cursor){
    const {created_at,id}=cursor;
    query=query.or('created_at.lt.'+created_at+',and(created_at.eq.'+created_at+',id.lt.'+id+')');
  }
  const {data,error}=await query.order('created_at',{ascending:false}).order('id',{ascending:false}).limit(KM_TIMELINE_PAGE+1);
  if(error)throw error;
  const posts=data.slice(0,KM_TIMELINE_PAGE);
  return {posts,next:data.length>KM_TIMELINE_PAGE?posts.at(-1):null};
}
function kmPostPinControls(post,meta){
 if(post.is_pinned){
  const label=document.createElement('span');
  label.className='small km-post-pinned';
  label.textContent='📌 ピン留め';
  meta.append(label);
 }
 if(!window.kmIsAdmin||post.author_id!==current?.id||post.anonymous||post.women_only||post.expires_at)return;
 const button=document.createElement('button');
 button.type='button';
 button.className='ghost';
 button.textContent=post.is_pinned?'ピン留めを外す':'ピン留めする';
 button.onclick=async()=>{
  if(button.disabled||!kmConfirmTimelineRefresh())return;
  button.disabled=true;
  const uid=current?.id;
  try{
   const {error}=await client.rpc('kimetomo_set_timeline_pin',{p_post:post.id,p_pin:!post.is_pinned});
   if(error)throw error;
   if(current?.id!==uid)return;
   await loadTimeline();
   if(current?.id===uid)$('timeline-feed').scrollIntoView({block:'start'});
  }catch(error){
   kmTimelineActionError('ピン留めの変更に失敗しました: '+safeError(error));
  }finally{button.disabled=false}
 };
 meta.append(button);
}
async function loadTimelineOnce(older){
  const uid=current?.id,cursor=older?kmTimelineCursor:null;
  if(!client||!uid||(older&&!cursor))return;
  const feed=$('timeline-feed');
  const more=older?feed.querySelector('.km-timeline-more'):null;
  timelineLoading=true;
  if(more){more.disabled=true;more.textContent='読み込み中…'}
  else timelineStatus('投稿を読み込み中…');
  try{
    // 投稿の取得中にブロック・ミュートを確認し、両方が完了してから描画へ進む。
    const [page]=await Promise.all([kmTimelinePage(cursor),kmTimelineVisibility]);
    if(current?.id!==uid)return;
    const posts=older?page.posts.filter(p=>!document.getElementById('km-post-'+p.id)):[...page.posts];
    const focus=older?null:kmPendingPostId;
    // 通知や引用から開く投稿は、通常のページより古くても1件だけ取得する。
    if(focus&&!posts.some(p=>String(p.id)===String(focus))){
      const {data:one}=await client.from('kimetomo_timeline_posts').select('*').eq('id',focus).maybeSingle();
      if(one)posts.push(one);
    }
    if(current?.id!==uid)return;
    const ids=(posts||[]).map(p=>p.id);
    // 「♡いいね」は「❤️リアクション」にまとめたので読み込まない
    // 投稿IDが分かったら、写真・引用・コメントなどをまとめて読み込む。
    const polls=new Map();
    const [cr,rr,pr,vr,adminIds,,savedPosts,kmImgUrls,quoted]=await Promise.all([
      kmReadTimelineComments(ids),
      kmReadTimelineRows('kimetomo_timeline_reactions','post_id,user_id,emoji',ids,['post_id','user_id','emoji']),
      kmReadTimelineRows('kimetomo_timeline_polls','post_id,options',ids,['post_id']),
      kmReadTimelineRows('kimetomo_timeline_poll_votes','post_id,user_id,option_index',ids,['post_id','user_id']),
      kimetomoFetchAdmins(client),
      window.kmCommentReactLoad?.(ids), // コメント・返信へのリアクション（js/comment-reactions.js）
      window.kmSavedPosts?.ids(client, uid, ids).catch(() => undefined),
      kmPostImageUrls(posts).catch(error=>{
        console.warn('投稿写真のリンクを取得:',error);
        return new Map();
      }),
      window.kmQuoteFetch?.(posts).catch(()=>new Map()) ?? new Map()
    ]);
    if(current?.id!==uid)return;
    if(cr.error)throw cr.error;if(rr.error)throw rr.error;
    const comments=cr.data,commentsByPost=kmGroupTimelineRows(comments);
    const reactions=kmGroupTimelineRows(rr.data),votes=kmGroupTimelineRows(vr.data);
    // 🌷 匿名の相談：自分が書いたもの・（管理者だけ）誰が書いたか
    const anon=older&&window.kmAnon?window.kmAnon:{carrier:null,mine:new Set(),authors:new Map()};
    if((posts||[]).some(p=>p.anonymous)){try{
      const carrier=anon.carrier||(await client.rpc('kimetomo_anon_carrier_id')).data;
      const anonIds=[...posts.filter(p=>p.anonymous).map(p=>p.id),...comments.filter(c=>carrier&&c.author_id===carrier).map(c=>c.id)];
      const [mi,au]=await Promise.all([client.rpc('kimetomo_anon_mine',{p_ids:anonIds}),adminIds.has(uid)?client.rpc('kimetomo_admin_anon_authors',{p_ids:anonIds}):Promise.resolve({data:[]})]);
      if(current?.id!==uid)return;
      anon.carrier=carrier;
      for(const r of mi.data||[])anon.mine.add(r.ref_id);for(const r of au.data||[])anon.authors.set(r.ref_id,r.name);
    }catch(e){console.warn('匿名の情報を読めません',e)}}
    // アンケート（SQL未実行でもタイムラインは表示できるよう、エラーは無視）
    if(!pr.error)(pr.data||[]).forEach(p=>polls.set(String(p.post_id),p.options));
    const authors=[...new Set([...(posts||[]).map(p=>p.author_id),...comments.map(c=>c.author_id),...[...quoted.values()].map(p=>p.author_id)])];
    const profiles=await timelineReadAuthors(authors);if(current?.id!==uid)return;
    window.kmAnon=anon;
    const cards=document.createDocumentFragment();
    for(const post of posts){
      if(current?.id!==uid)return;
      if(kmBlocked.has(post.author_id))continue;
      if(window.kmIsMuted?.(post.author_id)&&String(post.id)!==String(focus))continue;
      const card=document.createElement('article');card.className='timeline-post'+(post.women_only?' km-women-post':'');card.id='km-post-'+post.id;
      const header=document.createElement('div');header.className='timeline-post-header';
      const profile=post.anonymous?{name:'匿名の相談'}:(profiles.get(post.author_id)||{name:post.author_id===current.id?(current.user_metadata?.display_name||'自分'):'メンバー'});
      const userRow=document.createElement('div');userRow.className='timeline-user';
      const info=document.createElement('div');info.className='timeline-user-info';
      const author=document.createElement('strong');author.textContent=post.anonymous?'🌷 匿名の相談':profile.name;if(!post.anonymous)author.dataset.kmUid=post.author_id;
      info.append(author);if(!post.anonymous){const kmB=kimetomoBadge(post.author_id,adminIds);if(kmB)info.append(kmB)}
      const avatarButton=document.createElement('button');avatarButton.type='button';avatarButton.className='km-author-avatar-button';
      avatarButton.setAttribute('aria-label',profile.name+'のプロフィールを開く');avatarButton.title='プロフィールを見る';
      avatarButton.append(timelineMakeAvatar(profile));if(!post.anonymous){avatarButton.dataset.kmPresence=post.author_id;if(adminIds.has(post.author_id))avatarButton.classList.add('km-admin-ring');else if(window.kmManagers?.has(post.author_id))avatarButton.classList.add('km-manager-ring')}
      avatarButton.onclick=()=>{if(!post.anonymous)kmOpenMemberProfile(post.author_id,profile,adminIds.has(post.author_id))};
      userRow.append(avatarButton,info);
      const date=document.createElement('span');date.className='small';date.textContent=kmTimeAgo(post.created_at);date.title=new Date(post.created_at).toLocaleString('ja-JP');
      const kmMeta=document.createElement('div');kmMeta.className='km-post-meta';kmMeta.append(date);header.append(userRow,kmMeta);
      if(post.edited_at){const e=document.createElement('span');e.className='small km-post-edited';e.textContent='編集済み';e.title=new Date(post.edited_at).toLocaleString('ja-JP')+' に編集';kmMeta.append(e)}
      if(post.anonymous){const mine=window.kmAnon?.mine.has(post.id),who=window.kmAnon?.authors.get(post.id);if(mine||who){const a=document.createElement('span');a.className='small km-post-women';a.textContent=mine?'（あなたの相談）':'👑 書いた人：'+who;kmMeta.append(a)}
        if(mine&&!adminIds.has(current.id)){const d=document.createElement('button');d.type='button';d.className='ghost km-post-del';d.textContent='削除';d.onclick=async()=>{if(!confirm('この相談を削除しますか？'))return;d.disabled=true;const {error}=await client.rpc('kimetomo_anon_delete',{p_kind:'post',p_id:post.id});if(error){timelineStatus('削除に失敗: '+safeError(error));d.disabled=false;return}await loadTimeline()};kmMeta.append(d)}}
      // 🔰 キメ友ではじめての投稿（supabase/first_post.sql）。反応しやすいように目立たせる
      if(post.first_post){card.classList.add('km-first-post');const f=document.createElement('span');f.className='small km-post-first';f.textContent='🔰 はじめての投稿';f.title='キメ友ではじめての投稿です。リアクションやコメントで迎えてあげてね';kmMeta.append(f)}
      if(post.women_only){const w=document.createElement('span');w.className='small km-post-women';w.textContent='🌷 女性だけに公開';w.title='女性だけの部屋のメンバーにだけ見えています';kmMeta.append(w)}
      if(post.expires_at){const left=Math.max(0,new Date(post.expires_at)-Date.now()),x=document.createElement('span');x.className='small km-post-expire';x.textContent=left<3600000?'⏳ まもなく消えます':'⏳ あと'+Math.floor(left/3600000)+'時間で消えます';x.title='24時間で消える投稿';kmMeta.append(x)}
      const body=document.createElement('div');body.className='timeline-post-body';kmLinkify(body,kmMediaOnly(post)?'':post.body);
    if(post.body.length>200||post.body.split('\n').length>6){body.classList.add('km-clamp');const moreBtn=document.createElement('button');moreBtn.type='button';moreBtn.className='km-readmore';moreBtn.textContent='…続きを読む';moreBtn.onclick=()=>{body.classList.remove('km-clamp');moreBtn.remove()};queueMicrotask(()=>body.after(moreBtn))}
      const actions=document.createElement('div');actions.className='timeline-actions';
      
      kmPostPinControls(post,kmMeta);
      if(post.author_id===current.id&&!kmMediaOnly(post)){const ed=document.createElement('button');ed.type='button';ed.className='ghost km-post-edit';ed.textContent='編集';ed.onclick=()=>kmEditPost(post,body,ed);kmMeta.append(ed)}
      if(post.author_id===current.id||adminIds.has(current.id)){const del=document.createElement('button');del.type='button';del.className='ghost';const byAdmin=post.author_id!==current.id&&!(post.anonymous&&window.kmAnon?.mine.has(post.id));del.textContent=byAdmin?'🛡 削除':'削除';del.onclick=async()=>{const reason=kmConfirmDeletion('投稿',byAdmin,post.anonymous);if(reason===null)return;del.disabled=true;try{const result=await client.from('kimetomo_timeline_posts').delete().eq('id',post.id).match(adminIds.has(current.id)?{}:{author_id:current.id});if(result.error)throw result.error;if(post.image_path&&(adminIds.has(current.id)||post.author_id===current.id))await client.storage.from(KM_POST_IMAGES).remove([post.image_path]).catch(()=>{});await kmRemoveAttachment(post.video_path,KM_POST_VIDEOS);const done=await kmDeletionNotice(byAdmin,post.anonymous,post.author_id,'投稿',reason,post.video_path&&post.body===KM_VIDEO_ONLY?'（動画の投稿）':post.body===KM_IMAGE_ONLY?'（画像の投稿）':post.body);await loadTimeline();if(done)timelineStatus(done)}catch(e){timelineStatus('削除に失敗: '+safeError(e))}finally{del.disabled=false}};del.classList.add('km-post-del');kmMeta.append(del)}
      const savePost = savedPosts && window.kmSavedPosts.button(post.id, current.id, client, savedPosts.has(post.id));
      if (savePost) kmMeta.append(savePost);
      {const qb=window.kmQuoteButton?.(post,profile.name);if(qb)kmMeta.append(qb)}
      if(window.kmReportButton&&!adminIds.has(current.id)&&post.author_id!==current.id&&!window.kmAnon?.mine.has(post.id))kmMeta.append(window.kmReportButton({kind:'post',id:post.id,userId:post.anonymous?null:post.author_id,who:post.anonymous?null:profile.name}));const quoteEl=window.kmQuoteEmbed?.(post,quoted,profiles);
      kmAttachLinkPreview(body,post.body);const pollEl=kmRenderPoll(post,polls.get(String(post.id)),votes.get(String(post.id))||[]);const attachment=kmPostImageEl(kmImgUrls.get(post.image_path))||kmPostVideoEl(post.video_path,post.video_thumbnail);card.append(header,...(kmMediaOnly(post)?[]:[body]),...(quoteEl?[quoteEl]:[]),...(attachment?[attachment]:[]),...(pollEl?[pollEl]:[]),actions);
      window.kmAddResponseIntent?.(post,header);
      await kmRenderDiscussion(post,card,commentsByPost.get(String(post.id))||[],reactions.get(String(post.id))||[],profiles,adminIds);
      cards.append(card);
    }
    if(current?.id!==uid)return;
    kmTimelineCursor=page.next;
    if(page.next){
      const button=document.createElement('button');
      button.type='button';button.className='ghost full km-timeline-more';
      button.textContent='もっと見る（前の投稿を読み込む）';
      button.onclick=()=>loadTimeline({older:true});
      cards.append(button);
    }
    if(older){
      more?.remove();
      feed.append(cards);
    }else{
      if(!posts.length)cards.append('まだ投稿がありません。最初の投稿をしてみよう！');
      feed.replaceChildren(cards);
      window.kmLiveClearNew?.();
      window.kmTimelineLoadedAt=Date.now();
      window.kmTimelineMarkSeen?.(page.posts);
      window.kmLoadMoods?.();
    }
    timelineStatus('');
    kmTryFocusPost();
    window.kmDecorateMoods?.();
  }catch(e){
    console.warn('タイムラインの読み込み:',e);
    if(more)kmTimelineActionError('前の投稿を読み込めませんでした。もう一度お試しください。');
    else timelineStatus('タイムラインを読み込めませんでした。通信状況を確認して、もう一度お試しください。');
  }finally{
    timelineLoading=false;
    if(more?.isConnected){
      more.disabled=false;
      more.textContent='もっと見る（前の投稿を読み込む）';
    }
  }
}
/* タイムラインの「未読」（NEW の印・区切り線・下の「次の未読」ボタン）は使いにくいので 2026-11-26 に廃止。
   タイムラインを開いたら、読み込んだ投稿はすべて見たことにする（js/poll.js） */
try{for(const k of Object.keys(localStorage))if(k==='km-tl-auto-resume'||k.startsWith('km-tl-viewed-'))localStorage.removeItem(k)}catch{}

// コメント通知：DBに保存された通知を読み込み、当人だけが既読化できる
window.kmChatTargetRoom=new URLSearchParams(location.search).get('room')||null;
// 返信の通知から開いたときに、そのメッセージまで動かす（js/chat-reply.js）
window.kmChatFocusMsg=new URLSearchParams(location.search).get('msg')||null;
let kmNotifyTimer=null,kmNotifyBusy=false,kmPendingPostId=new URLSearchParams(location.search).get('post'),kmNotifyUserId=null;
const KM_UNREAD_LIMIT=200;
let kmUnreadRows=null,kmUnreadRead=null,kmUnreadRetry=null,kmUnreadSince=0,kmUnreadStart=null;
function kmStopNotifications(){
 if(kmNotifyTimer){clearInterval(kmNotifyTimer);kmNotifyTimer=null}
 clearTimeout(kmUnreadRetry);
 clearTimeout(kmUnreadStart);
 kmUnreadRows=null;kmUnreadRead=null;kmUnreadSince=0;
 window.kmLiveStop?.();
 kmNotifyUserId=null;kmNotifyBusy=false;
 kmPaintNotifyCount(0);
 kmSetDmBadge(0);
 const panel=$('km-notify-panel');if(panel)panel.classList.add('hide');
}
function kmStartNotifications(){
 if(!current)return;
 if(kmNotifyUserId===current.id)return;
 kmStopNotifications();kmNotifyUserId=current.id;
 window.kmPushStart?.(current.id);
 // 接続が切れた間は定期確認する。接続中は期限切れで消えた通知を低頻度で反映する。
 kmNotifyTimer=setInterval(()=>{
  if(!document.hidden&&(!window.kmLiveOk||(kmUnreadRows?.size&&Date.now()-kmUnreadSince>15*60000)))kmCheckUnread();
 },90000);
 window.kmLiveStart?.();
 kmUnreadStart=setTimeout(()=>{if(!document.hidden&&!window.kmLiveOk)kmCheckUnread()},3000);
}
function kmCheckUnread(retry){
 const uid=current?.id;
 if(!uid||uid!==kmNotifyUserId||!client)return;
 if(!$('km-notify-panel').classList.contains('hide'))return kmLoadNotifications();
 if(kmUnreadRead)return kmUnreadRead.promise;
 const read={changes:new Map()};
 kmUnreadRead=read;
 read.promise=(async()=>{
  try{
   const {data,error}=await client.from('kimetomo_bell_notifications').select('id,actor_id,kind,ref_id')
    .eq('recipient_id',uid).neq('kind','chat').is('read_at',null).order('created_at',{ascending:false}).limit(KM_UNREAD_LIMIT);
   if(error)throw error;
   if(kmUnreadRead!==read||current?.id!==uid)return;
   kmUnreadRows=new Map((data||[]).map(row=>[String(row.id),row]));
   kmUnreadSince=Date.now();
   for(const [id,row] of read.changes)kmApplyUnreadRow(id,row);
   if($('km-notify-panel').classList.contains('hide'))kmPaintUnread();
  }catch{
   if(!retry&&kmUnreadRead===read){
    clearTimeout(kmUnreadRetry);
    kmUnreadRetry=setTimeout(()=>{if(!document.hidden&&kmNotifyUserId===uid)kmCheckUnread(true)},3000);
   }
  }finally{if(kmUnreadRead===read)kmUnreadRead=null}
 })();
 return read.promise;
}
function kmApplyUnreadRow(id,row){
 if(row.read_at)kmUnreadRows.delete(id);
 else kmUnreadRows.set(id,row);
}
function kmPaintUnread(){
 const rows=[...kmUnreadRows.values()];
 // 同じ人から同じ行き先への通知は 1 件として数える（一覧と数をそろえる）
 const count=new Set(rows.map((n,i)=>kmNoticeGroupKey(n)||'one:'+i)).size;
 kmSetDmBadge(rows.filter(n=>n.kind==='dm').length);
 kmPaintNotifyCount(count);
}
function kmPaintNotifyCount(count){
 const badge=$('km-notify-count');
 badge.textContent=count>99?'99+':String(count);
 badge.classList.toggle('hide',!count);
 $('km-notify-button').setAttribute('aria-label',count?'通知を開く（未読 '+count+'件）':'通知を開く');
}
window.kmApplyLiveBell=row=>{
 const uid=current?.id;
 if(!uid||row?.id==null||row.recipient_id!==uid||kmNotifyUserId!==uid||row.kind==='chat')return true;
 const id=String(row.id);
 kmUnreadRead?.changes.set(id,row);
 if(!kmUnreadRows||kmUnreadRows.size>=KM_UNREAD_LIMIT)return false;
 kmApplyUnreadRow(id,row);
 if(!$('km-notify-panel').classList.contains('hide'))return false;
 kmPaintUnread();
 return true;
};
window.kmCheckUnread=kmCheckUnread;
// 下の「DM」タブの赤い数字（まだ読んでいない個人チャットの通数。DM 1通ごとにベルの通知が1件できるので、その件数を数える。通信は増えない）
let kmDmBadgeEl=null;
function kmSetDmBadge(n){
 if(!kmDmBadgeEl){const a=document.querySelector('.km-bottom-nav a[href="./dm.html"]');if(!a)return;kmDmBadgeEl=document.createElement('span');kmDmBadgeEl.className='km-nav-badge hide';a.append(kmDmBadgeEl)}
 kmDmBadgeEl.textContent=n>99?'99+':String(n||0);kmDmBadgeEl.classList.toggle('hide',!n);
}
// 投稿にコメント・返信・リアクションしたら、その投稿についての自分あての通知を既読にする（一覧には残す）
function kmReadNoticesForPost(postId){
 if(!current||!client||!postId)return;
 const id=String(postId);
 client.from('kimetomo_bell_notifications').update({read_at:new Date().toISOString()})
  .eq('recipient_id',current.id).is('read_at',null)
  .in('kind',['comment','reply','reaction','image_post','admin_notice']).in('ref_id',[id,'wpost:'+id,'wcom:'+id])
  .then(({error})=>{if(!error&&!window.kmLiveOk)kmCheckUnread()},()=>{});
}
// 下に引っぱったときに、今見ているタブのデータだけを読み直す
window.kmRefreshData=async()=>{
 if(!current||!client)return;
 const tab=window.kmActiveTab;
 const jobs=[kmCheckUnread()];
 if(tab==='chat')jobs.push(loadChat({full:true}));
 else if(tab==='profile')jobs.push(loadMyProfile());
 else if(tab==='admin')jobs.push(window.kmRefreshAdmin?.());
 else jobs.push(loadTimeline());
 await Promise.all(jobs);
};
let kmNoticeUnreadIds=[],kmNoticeDmLeft=0;
// 同じ人・種類・行き先の通知をまとめる。個人チャットは相手ごとにまとめる。
function kmNoticeGroupKey(n){
 if(!n.actor_id||n.kind==='admin_notice')return null;
 if(n.kind==='dm')return 'dm:'+n.actor_id;
 return n.ref_id?JSON.stringify([n.actor_id,n.kind,n.ref_id]):null;
}
// まとめた通知は、いちばん新しいものを先頭に表示する。
function kmGroupNotices(notices){
 const out=[],byKey=new Map();
 for(const n of notices){
  const key=kmNoticeGroupKey(n);
  const g=key&&byKey.get(key);
  if(g){g.ids.push(n.id);g.more++;if(!n.read_at)g.read_at=null;continue}
  const item={...n,ids:[n.id],more:0};
  out.push(item);if(key)byKey.set(key,item);
 }
 return out;
}
// 通知パネルを開いて一覧を見たら、表示した通知を既読にする（赤い数字を消す。黄色い枠は 3 秒見せてから消す）
// 個人チャットの通知だけは、ここでは既読にしない（会話を開くか、その通知を押すまで未読。DM の一覧の「新着」を消さないため）
async function kmMarkShownNoticesRead(){
 const ids=kmNoticeUnreadIds.slice();if(!ids.length||!current||!client)return;
 const {error}=await client.from('kimetomo_bell_notifications').update({read_at:new Date().toISOString()}).eq('recipient_id',current.id).in('id',ids).is('read_at',null);
 if(error)return;
 kmNoticeUnreadIds=kmNoticeUnreadIds.filter(id=>!ids.includes(id));
 const left=kmNoticeDmLeft; // まだ開いていない個人チャットをくれた人の数（ベルの数字に残す）
 kmPaintNotifyCount(left);
 const done=new Set(ids.map(String));
 setTimeout(()=>{document.querySelectorAll('#km-notify-list .km-notify-item.unread').forEach(b=>{if((b.dataset.ids||'').split(',').every(id=>done.has(id)))b.classList.remove('unread')})},3000);
}
let kmNotifyAgain=false;
const kmAdminNoticeItems=new Map([
 ['report','km-report-fold'],['bug','km-bugadm-fold'],['flag','km-flag-fold'],
 ['wroom','km-wroom-fold'],['wroomflag','km-wroom-fold'],['wroom_male','km-wroom-fold'],['wroom_guard','km-wroom-fold'],
 ['waitlist','km-waitlist-fold'],['waitlist_auto','km-waitlist-fold'],['support_paypay','km-support-fold']
]);
async function kmOpenNoticePost(id,comments=false,commentId=null){
 if(!current||!document.body.classList.contains('km-nav-ready'))return;
 window.kmActiveTab='timeline';window.kmSetNavReady(true);
 const url=new URL(location.href);url.searchParams.delete('tab');history.replaceState(null,'',url.pathname+url.search+url.hash);
 if(id)await window.kmOpenPost(id,{comments,commentId});
 else timelineStatus('この通知から投稿を開けませんでした');
}
async function kmLoadNotifications(){
 if(!current||!client||!kmNotifyUserId||current.id!==kmNotifyUserId)return;
 // 読み込み中にほかの端末で既読になったなどで呼ばれたら、捨てずに、終わってからもう一度読む
 if(kmNotifyBusy){kmNotifyAgain=true;return}
 kmNotifyBusy=true;kmNotifyAgain=false;const userId=current.id;
 try{
  // グループチャットはベルに出さない（プッシュ通知と、下の「グループ」タブの赤い数字でお知らせ）
  const {data,error}=await client.from('kimetomo_bell_notifications')
   .select('id,kind,actor_id,ref_id,body,created_at,read_at,push_text,url')
   .eq('recipient_id',userId).neq('kind','chat').order('created_at',{ascending:false}).limit(100);
  if(error)throw error;
  if(!current||current.id!==userId)return;
  const raw=data||[],notices=kmGroupNotices(raw),unread=notices.filter(n=>!n.read_at).length;
  $('km-notify-readall').classList.toggle('hide',unread===0);
  kmNoticeUnreadIds=raw.filter(n=>!n.read_at&&n.kind!=='dm').map(n=>n.id);
  kmNoticeDmLeft=new Set(raw.filter(n=>!n.read_at&&n.kind==='dm').map(n=>n.actor_id)).size;
  kmSetDmBadge(raw.filter(n=>!n.read_at&&n.kind==='dm').length);
  kmPaintNotifyCount(unread);
  const actorIds=[...new Set(notices.map(n=>n.actor_id).filter(Boolean))];
  const names=await window.kmDisplayNames(actorIds);
  const list=$('km-notify-list');list.replaceChildren();
  if(!notices.length){const p=document.createElement('p');p.className='small';p.textContent='通知はまだありません';list.append(p)}
  for(const n of notices){
    const who=(names.get(n.actor_id)||'友達')+'さん';
    const label=n.kind==='admin_notice'?(n.push_text||'👑 管理者へのお知らせ'):n.kind==='image_post'?'🖼 '+who+'が画像を投稿しました':n.kind==='chat'?'🗨️ '+who+'がグループチャットに投稿しました':n.kind==='chat_reply'?'↩️ '+who+'がグループチャットであなたに返信しました':n.kind==='dm'?'✉️ '+who+'から個人チャットが届きました':n.kind==='reaction'?((n.body||'').split(' ')[0]||'❤️')+' '+who+'があなたの'+(String(n.ref_id||'').startsWith('rcom:')?'コメント':'投稿')+'にリアクションしました':n.kind==='reply'?'↩️ '+who+'があなたのコメントに返信しました':'💬 '+who+'があなたの投稿にコメントしました';
    const b=document.createElement('button');b.type='button';b.className='km-notify-item'+(!n.read_at?' unread':'');b.dataset.ids=n.ids.join(',');
    const title=document.createElement('strong');title.textContent=label;
    const body=document.createElement('span');body.className='small';body.textContent=n.kind==='reaction'?'「'+((n.body||'').split(' ').slice(1).join(' ')||'投稿')+'」　👤 タップすると、押してくれた人のプロフィールが開きます':(n.body||'');
    const date=document.createElement('span');date.className='small';date.textContent=kmTimeAgo(n.created_at)+(n.more?'　（'+who+'からほかに '+n.more+' 件）':'');date.title=new Date(n.created_at).toLocaleString('ja-JP');
    b.append(title,body,date);b.onclick=async()=>{
      if(!n.read_at){const {error:e}=await client.from('kimetomo_bell_notifications').update({read_at:new Date().toISOString()}).in('id',n.ids).eq('recipient_id',userId);if(e){$('km-notify-status').textContent='既読処理に失敗: '+safeError(e);return}}
      $('km-notify-panel').classList.add('hide');
      if(n.kind==='reaction'&&n.actor_id){const adm=await kimetomoFetchAdmins(client);kmOpenMemberProfile(n.actor_id,{name:names.get(n.actor_id)||'メンバー'},adm.has(n.actor_id));kmLoadNotifications();return}
      if(n.kind==='dm'){location.href='./dm.html?to='+encodeURIComponent(n.actor_id);return}
      if(n.kind==='admin_notice'){
        const item=kmAdminNoticeItems.get(n.ref_id);
        if(item){if(window.kmIsAdmin)window.kmOpenAdminItem?.(item)}
        else if(n.ref_id==='bugreply'){const id='km-bug-fold';document.querySelector('.km-bottom-nav [data-km-go="profile"]')?.click();setTimeout(()=>{const f=document.getElementById(id);if(f){$('bug-panel').open=true;if(f.open)f.dispatchEvent(new Event('toggle'));else f.open=true;f.scrollIntoView({behavior:'smooth',block:'start'})}},500)}
        else if(n.ref_id==='wroom_ok'||n.ref_id==='wroom_ng'||n.ref_id==='wroom_ai_free'){
          const room=(n.url||'').match(/room=([0-9a-f-]+)/);
          if(room)window.kmChatTargetRoom=room[1];
          if(n.ref_id!=='wroom_ai_free')await loadRooms({fresh:true}).catch(e=>console.warn('ルームの読み込み:',e));
          document.querySelector('.km-bottom-nav [data-km-go="chat"]')?.click();
        }else if(/^(wpost|wcom|first):/.test(n.ref_id||''))await kmOpenNoticePost(n.ref_id.replace(/^(wpost|wcom|first):/,''),n.ref_id.startsWith('wcom:'));
        kmLoadNotifications();return;
      }
      if(n.kind==='chat'||n.kind==='chat_reply'){if(n.ref_id)window.kmChatTargetRoom=String(n.ref_id);if(n.kind==='chat_reply'){const mm=(n.url||'').match(/msg=([0-9a-f-]+)/);window.kmChatFocusMsg=mm?mm[1]:null}document.querySelector('.km-bottom-nav [data-km-go="chat"]')?.click();kmLoadNotifications();return}
      await kmOpenNoticePost(n.ref_id,n.kind==='comment'||n.kind==='reply');kmLoadNotifications();
    };
    list.append(b);
    if(n.kind==='reaction'&&n.ref_id){const go=document.createElement('button');go.type='button';go.className='ghost km-notify-sub';const rcom=String(n.ref_id).startsWith('rcom:');go.textContent=rcom?'📄 リアクションされたコメントの投稿を見る':'📄 リアクションされた投稿を見る';go.onclick=async()=>{if(!n.read_at)await client.from('kimetomo_bell_notifications').update({read_at:new Date().toISOString()}).in('id',n.ids).eq('recipient_id',userId);$('km-notify-panel').classList.add('hide');const postId=rcom?new URLSearchParams(String(n.url||'').split('?')[1]||'').get('post'):n.ref_id;await kmOpenNoticePost(postId,rcom,rcom?n.ref_id.slice(5):null);kmLoadNotifications()};list.append(go)}
  }
  $('km-notify-status').textContent=notices.length>=100?'新しい順に100件を表示しています':'';
 }catch(e){$('km-notify-status').textContent='通知の取得に失敗: '+safeError(e)}
 finally{kmNotifyBusy=false;if(kmNotifyAgain){kmNotifyAgain=false;setTimeout(kmLoadNotifications,300)}}
}
// ===== 2段階認証（認証アプリ） =====
let kmMfaUser=null;
function kmMfaGate(user){
 kmMfaUser=user;
 current=null;
 kmHideMember();
 show('auth',false);
 show('km-mfa',true);
 $('km-session-loading')?.classList.add('hide');
 $('km-mfa-status').textContent='';
 $('km-mfa-code').value='';
 setTimeout(()=>$('km-mfa-code').focus(),150);
}
async function kmMfaVerified(){
 const {data,error}=await client.auth.mfa.listFactors();if(error)throw error;
 return (data?.all||data?.totp||[]).filter(f=>f.factor_type==='totp');
}
$('km-mfa-submit').onclick=async()=>{
 const code=$('km-mfa-code').value.replace(/\D/g,'');const st=$('km-mfa-status');
 if(code.length!==6){st.textContent='6桁の数字を入力してください。';return}
 busy('km-mfa-submit',true);st.textContent='確認しています…';
 try{
  const factor=(await kmMfaVerified()).find(f=>f.status==='verified');
  if(!factor)throw Error('2段階認証の設定が見つかりません。');
  const {error}=await client.auth.mfa.challengeAndVerify({factorId:factor.id,code});
  if(error){st.textContent='確認コードが違うか、時間切れです。認証アプリに出ている新しいコードを入力してください。';$('km-mfa-code').value='';return}
  st.textContent='';const u=kmMfaUser;kmMfaUser=null;show('km-mfa',false);
  if(u)await sync(u);
  if(current)note('ログインしました','success');
 }catch(e){st.textContent='確認できませんでした: '+safeError(e)}
 finally{busy('km-mfa-submit',false)}
};
$('km-mfa-code').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('km-mfa-submit').click()}});
$('km-mfa-code').addEventListener('input',()=>{const v=$('km-mfa-code').value.replace(/\D/g,'');if(v.length===6)$('km-mfa-submit').click()});
// ログアウトする端末の通知を止める（次にこの端末を使う人に、前の人あての通知が届かないように。push.js）。長くても3秒で先へ進む
async function kmPushForget(){try{await Promise.race([window.kmPushOff?.(),new Promise(r=>setTimeout(r,3000))])}catch(e){console.warn('通知の解除:',e)}}
$('km-mfa-logout').onclick=async()=>{kmMfaUser=null;show('km-mfa',false);await kmPushForget();await client.auth.signOut();await sync(null)};
// 管理者メニュー：2段階認証の設定
async function kmMfaRender(done_msg){
 const box=$('km-mfa-box'),msg=$('km-mfa-msg'),state=$('km-mfa-state');if(!box||!client||!current)return;
 box.replaceChildren();msg.textContent='読み込み中…';
 let factors=[];
 try{factors=await kmMfaVerified()}catch(e){msg.textContent='読み込めません: '+safeError(e);return}
 msg.textContent=done_msg||'';
 const done=factors.find(f=>f.status==='verified');
 const mk=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
 if(done){
  state.textContent='✅ 設定済み';
  box.append(mk('p','','ログインのたびに、パスワードのあとに確認コードを入力します。'));
  const off=mk('button','ghost full','2段階認証をやめる');off.type='button';
  off.onclick=async()=>{if(!confirm('2段階認証をやめますか？\nやめると、パスワードだけでログインできるようになります。'))return;off.disabled=true;
   const {error}=await client.auth.mfa.unenroll({factorId:done.id});
   if(error){msg.textContent='やめられませんでした: '+safeError(error);off.disabled=false;return}
   kmMfaRender('2段階認証をやめました。')};
  box.append(off);return;
 }
 state.textContent='未設定';
 const start=mk('button','full','2段階認証を設定する');start.type='button';box.append(start);
 start.onclick=async()=>{
  start.disabled=true;msg.textContent='準備しています…';
  try{
   // 途中でやめた設定が残っていたら消してから作り直す
   for(const f of factors.filter(f=>f.status!=='verified'))await client.auth.mfa.unenroll({factorId:f.id});
   const {data,error}=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'キメ友 管理者 '+new Date().toISOString().slice(0,10),issuer:'kimetomo.com'});
   if(error)throw error;
   msg.textContent='';box.replaceChildren();
   box.append(mk('p','','① 認証アプリに追加します。iPhoneの「パスワード」アプリなら「📲 パスワードアプリに追加する」、Google Authenticatorなら「セットアップキーをコピー」を使います。両方に追加したいときは、「有効にする」を押す前に両方へ追加してください（どちらにも同じコードが出ます）。'));
   const add=mk('a','km-mfa-add','📲 パスワードアプリに追加する');add.href=data.totp.uri;box.append(add);
   box.append(mk('p','small','コピーしたセットアップキーは、認証アプリの「セットアップキーを入力」に貼り付けます。このキーは人に見せないでください。'));
   const copy=mk('button','ghost full','🔑 セットアップキーをコピー');copy.type='button';
   copy.onclick=async()=>{try{await navigator.clipboard.writeText(data.totp.secret);copy.textContent='✓ コピーしました'}catch{msg.textContent='コピーできませんでした。'}};box.append(copy);
   box.append(mk('p','','② 認証アプリに出た6桁の確認コードを入力して「有効にする」を押します。'));
   const input=mk('input');input.inputMode='numeric';input.autocomplete='one-time-code';input.maxLength=6;input.placeholder='123456';box.append(input);
   const ok=mk('button','full','有効にする');ok.type='button';ok.style.marginTop='8px';box.append(ok);
   const cancel=mk('button','ghost full','やめる');cancel.type='button';cancel.style.marginTop='8px';box.append(cancel);
   ok.onclick=async()=>{const code=input.value.replace(/\D/g,'');if(code.length!==6){msg.textContent='6桁の数字を入力してください。';return}
    ok.disabled=true;msg.textContent='確認しています…';
    const {error:e2}=await client.auth.mfa.challengeAndVerify({factorId:data.id,code});
    ok.disabled=false;
    if(e2){msg.textContent='確認コードが違うか、時間切れです。新しいコードを入力してください。';return}
    kmMfaRender('✅ 2段階認証を有効にしました。次のログインから確認コードが必要になります。')};
   cancel.onclick=async()=>{cancel.disabled=true;await client.auth.mfa.unenroll({factorId:data.id});kmMfaRender('設定をやめました。')};
  }catch(e){msg.textContent='設定を始められませんでした: '+safeError(e);start.disabled=false}
 };
}
$('km-mfa-fold')?.addEventListener('toggle',e=>{if(e.target.open)kmMfaRender()});
// 引用から元の投稿へ移動する。読み込み済みなら下書きもそのまま残す。
window.kmJumpToPost=async id=>{
 if(!id||!client||!current)return false;
 if(!document.getElementById('km-post-'+id)&&!kmConfirmTimelineRefresh())return false;
 return window.kmOpenPost(id);
};
let kmPendingDiscussion=null;
function kmTryFocusPost(){
 if(!kmPendingPostId||kmTimelineAgain)return;
 const el=document.getElementById('km-post-'+kmPendingPostId);
 const discussion=String(kmPendingDiscussion?.postId)===String(kmPendingPostId)?kmPendingDiscussion:null;
 kmPendingPostId=null;kmPendingDiscussion=null;
 if(!el){timelineStatus('この投稿は表示できません（削除されたか、非表示にしている人の投稿です）');return}
 let target=el;
 if(discussion){
   el.querySelector('.km-comment-area')?.classList.remove('hide');
   el.querySelector('.km-comment-toggle')?.setAttribute('aria-expanded','true');
   const comment=discussion.commentId&&document.getElementById('km-comment-'+discussion.commentId);
   if(comment&&el.contains(comment))target=comment;
 }
 target.classList.add('km-highlight');target.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>target.classList.remove('km-highlight'),2500);
}
// 通報の一覧などから投稿を開く（js/report.js）。開けたら true
window.kmOpenPost=async(id,{comments=false,commentId=null}={})=>{if(!id)return false;kmPendingPostId=id;kmPendingDiscussion=comments?{postId:id,commentId}:null;if(!document.getElementById('km-post-'+id)||kmTimelineP)await loadTimeline();kmTryFocusPost();return !!document.getElementById('km-post-'+id)};
window.kmLoadBlocks=()=>kmLoadBlocks();
$('km-notify-button').onclick=async()=>{$('km-notify-panel').classList.toggle('hide');if(!$('km-notify-panel').classList.contains('hide')){$('km-notify-panel').scrollIntoView({behavior:'smooth',block:'start'});await kmLoadNotifications();kmMarkShownNoticesRead()}};
$('km-notify-close').onclick=()=>$('km-notify-panel').classList.add('hide');
// 広い画面（1200px以上）では、通知を右側にいつも出しておく。
// 画面を見て手を動かしたら（マウス・キー・スクロール）「見た」ことにして、3 秒後に既読にする（ベルを押しても既読）。
// 2026-11-27：今まではベルを押さないと既読にならず、PC で見えていた通知が iPhone では未読のまま残っていた。
// 席を外している間（画面が隠れている・手を動かしていない）は既読にしない。
(function(){
 const mq=matchMedia('(min-width: 1200px)'),panel=$('km-notify-panel');if(!panel)return;
 const keep=()=>{if(!mq.matches||!current||!document.body.classList.contains('km-nav-ready'))return;if(panel.classList.contains('hide')){panel.classList.remove('hide');kmLoadNotifications()}};
 new MutationObserver(keep).observe(panel,{attributes:true,attributeFilter:['class']});
 new MutationObserver(keep).observe(document.body,{attributes:true,attributeFilter:['class']});
 mq.addEventListener?.('change',()=>{if(mq.matches)keep();else panel.classList.add('hide')});
 document.addEventListener('click',async e=>{
  if(!mq.matches||!e.target.closest?.('#km-notify-button'))return;
  e.stopPropagation();keep();panel.scrollTop=0;await kmLoadNotifications();kmMarkShownNoticesRead();
 },true);
 let seenTimer=null;
 const showing=()=>mq.matches&&!document.hidden&&!panel.classList.contains('hide');
 const seen=()=>{
  if(seenTimer||!kmNoticeUnreadIds.length||!showing())return;
  seenTimer=setTimeout(()=>{seenTimer=null;if(showing())kmMarkShownNoticesRead()},3000);
 };
 for(const ev of ['pointermove','pointerdown','keydown','wheel'])document.addEventListener(ev,seen,{passive:true});
})();

$('km-notify-readall').onclick=async()=>{
 if(!current)return;
 const {error}=await client.from('kimetomo_bell_notifications').update({read_at:new Date().toISOString()}).eq('recipient_id',current.id).is('read_at',null);
 if(error)$('km-notify-status').textContent='既読処理に失敗: '+safeError(error);else await kmLoadNotifications();
};
// 電波が戻ったときも数え直す（圏外・機内モードの間に、ほかの端末で読んだ分をそろえる）。
window.addEventListener('online',()=>{if(!document.hidden)kmCheckUnread()});
// iPhone で DM から「戻る」と、前の画面がそのまま戻る（数が古いまま）。そのときもベルと DM の数を数え直す
window.addEventListener('pageshow',e=>{if(e.persisted)kmCheckUnread()});
/* ===== 画像投稿（管理者だけ。データベース側でも管理者以外は拒否） ===== */
const KM_POST_IMAGES='kimetomo-post-images',KM_IMAGE_ONLY='📷';
const KM_POST_VIDEOS='kimetomo-post-videos',KM_VIDEO_ONLY='🎬';
const kmMediaOnly=post=>(post.image_path&&post.body===KM_IMAGE_ONLY)||(post.video_path&&post.body===KM_VIDEO_ONLY);
const KM_VIDEO_LIMIT=50*1024*1024,KM_VIDEO_CHUNK=6*1024*1024;
function kmVideoType(file){
 if(!file.size||file.size>KM_VIDEO_LIMIT)return null;
 if(file.type==='video/quicktime'||file.type==='video/mp4')return file.type;
 // iPhoneの「ファイル」から選ぶと MIME 型が空になる場合がある。
 if(file.type&&file.type!=='application/octet-stream')return null;
 if(/\.mov$/i.test(file.name))return 'video/quicktime';
 if(/\.mp4$/i.test(file.name))return 'video/mp4';
 return null;
}
function kmCanAttachVideo(){
 return window.kmIsAdmin&&!$('km-women-only').checked&&!$('km-anon-post').checked&&!$('km-expire-24h').checked;
}
function kmClearVideoPick(){
 if(!$('km-video-file').files.length&&!$('km-video-player').hasAttribute('src'))return;
 const player=$('km-video-player');
 if(player.src?.startsWith('blob:'))URL.revokeObjectURL(player.src);
 player.onerror=null;
 player.removeAttribute('src');
 player.load();
 $('km-video-file').value='';
 $('km-video-preview').classList.add('hide');
}
function kmPaintVideoPicker(){
 const allowed=kmCanAttachVideo();
 $('km-video-pick').classList.toggle('hide',!allowed);
 if(!allowed&&$('km-video-file').files.length){
  kmClearVideoPick();
  timelineStatus('動画を外しました。動画は一般タイムラインの通常の投稿に添付できます');
 }
}
for(const id of ['km-anon-post','km-expire-24h'])$(id).addEventListener('change',kmPaintVideoPicker);
$('km-video-pick').onclick=()=>$('km-video-file').click();
$('km-video-remove').onclick=kmClearVideoPick;
$('km-video-file').onchange=()=>{
 const file=$('km-video-file').files[0];
 if(!file||!kmCanAttachVideo()){kmClearVideoPick();return}
 if(!kmVideoType(file)){
  kmClearVideoPick();
  timelineStatus('50MB以下のMP4またはMOV動画を選んでください');
  return;
 }
 kmClearImagePick();
 const player=$('km-video-player');
 if(player.src?.startsWith('blob:'))URL.revokeObjectURL(player.src);
 player.onerror=()=>{
  if($('km-video-file').files[0]===file){
   timelineStatus('この端末ではプレビューを再生できません。動画は投稿できます');
  }
 };
 player.src=URL.createObjectURL(file);
 $('km-video-preview').classList.remove('hide');
 timelineStatus('');
};
function kmLoadMediaScript(src,integrity){
 return new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=src;
  script.integrity=integrity;
  script.crossOrigin='anonymous';
  script.onload=resolve;
  script.onerror=()=>reject(Error('ファイルの処理に必要な機能を読み込めませんでした。もう一度お試しください'));
  document.head.append(script);
 });
}
async function kmUploadVideo(file,path,contentType){
 if(file.size<=KM_VIDEO_CHUNK){
  const {error}=await client.storage.from(KM_POST_VIDEOS).upload(path,file,{contentType,upsert:false});
  if(error)throw error;
  return;
 }
 if(!window.tus?.Upload){
  await kmLoadMediaScript(
   'https://cdn.jsdelivr.net/npm/tus-js-client@4.3.1/dist/tus.min.js',
   'sha384-UlHjK3F7TCQCEUpnoa1ohMbP2oaWB3Aypv4gMo511vaZ86uUZ0Zv7UzZ0J1zRUT1'
  );
 }
 const {data,error}=await client.auth.getSession();
 if(error||!data.session||data.session.user.id!==current?.id||!kmCanAttachVideo()){
  throw Error('ログイン状態を確認して、もう一度お試しください');
 }
 const host=new URL(PUBLIC_SUPABASE_URL).hostname.replace('.supabase.co','.storage.supabase.co');
 await new Promise((resolve,reject)=>{
  const upload=new window.tus.Upload(file,{
   endpoint:'https://'+host+'/storage/v1/upload/resumable',
   headers:{authorization:'Bearer '+data.session.access_token},
   metadata:{bucketName:KM_POST_VIDEOS,objectName:path,contentType},
   chunkSize:KM_VIDEO_CHUNK,
   uploadDataDuringCreation:true,
   retryDelays:[0,3000,5000,10000,20000],
   storeFingerprintForResuming:false,
   onProgress:sent=>timelineStatus('動画を送信中… '+Math.floor(sent/file.size*100)+'%'),
   onError:()=>reject(Error('動画を送信できませんでした。通信環境を確認して、もう一度お試しください')),
   onSuccess:resolve
  });
  upload.start();
 });
}
// プレビューの再生位置を変えず、投稿時に端末内で動画の1秒目を切り出す。
function kmVideoThumbnail(file){
 return new Promise(resolve=>{
  const video=document.createElement('video');
  const url=URL.createObjectURL(file);
  const finish=thumbnail=>{
   clearTimeout(timeout);
   video.onloadedmetadata=video.onseeked=video.onerror=null;
   video.removeAttribute('src');
   video.load();
   URL.revokeObjectURL(url);
   resolve(thumbnail);
  };
  const timeout=setTimeout(()=>finish(null),5000);
  video.muted=true;
  video.playsInline=true;
  video.preload='auto';
  video.onerror=()=>finish(null);
  video.onloadedmetadata=()=>{
   const time=Number.isFinite(video.duration)?Math.min(1,video.duration/2):1;
   video.currentTime=time;
  };
  video.onseeked=()=>{
   try{
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,480/Math.max(video.videoWidth,video.videoHeight));
    canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
    canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
    canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
    for(const quality of [.8,.6,.4]){
     const jpeg=canvas.toDataURL('image/jpeg',quality).split(',')[1];
     if(jpeg?.startsWith('/9j/')&&jpeg.length<=32768)return finish(jpeg);
    }
   }catch(error){console.warn('動画のサムネイル作成:',error)}
   finish(null);
  };
  video.src=url;
 });
}
function kmPostVideoEl(path,thumbnail){
 if(!path)return null;
 const button=document.createElement('button');
 button.type='button';
 button.className='ghost full';
 button.textContent='▶ 動画を再生';
 if(thumbnail){
  button.classList.add('km-video-thumb');
  button.setAttribute('aria-label','動画を再生');
  const poster=document.createElement('img');
  poster.alt='';
  poster.decoding='async';
  poster.onerror=()=>{
   button.classList.remove('km-video-thumb');
   button.textContent='▶ 動画を再生';
  };
  poster.src='data:image/jpeg;base64,'+thumbnail;
  const play=document.createElement('span');
  play.textContent='▶';
  play.setAttribute('aria-hidden','true');
  button.replaceChildren(poster,play);
 }
 let fallback;
 button.onclick=async()=>{
  const uid=current?.id;
  if(!uid||button.disabled)return;
  if(fallback){
   fallback.replaceWith(button);
   fallback=null;
  }
  button.disabled=true;
  button.setAttribute('aria-busy','true');
  button.classList.remove('km-video-thumb');
  button.setAttribute('aria-label','動画を読み込み中');
  button.textContent='動画を読み込み中…';
  try{
   const blob=await window.kmDC.videoBlob(client,uid,path,KM_VIDEO_LIMIT);
   if(current?.id!==uid||!button.isConnected)return;
   const source=URL.createObjectURL(blob);
   const player=document.createElement('video');
   player.className='km-post-video';
   if(thumbnail)player.poster='data:image/jpeg;base64,'+thumbnail;
   player.controls=true;
   player.playsInline=true;
   player.setAttribute('aria-label','投稿動画');
   const release=()=>{
    observer.disconnect();
    URL.revokeObjectURL(source);
   };
   const observer=new MutationObserver(()=>{if(!player.isConnected)release()});
   player.onerror=()=>{
    release();
    if(current?.id!==uid||!player.isConnected)return;
    button.classList.remove('km-video-thumb');
    button.textContent='動画を再読み込み';
    button.disabled=false;
    fallback=document.createElement('div');
    const save=document.createElement('a');
    save.href=URL.createObjectURL(blob);
    save.download=path.split('/').pop();
    const cleanup=new MutationObserver(()=>{
     if(save.isConnected)return;
     URL.revokeObjectURL(save.href);
     cleanup.disconnect();
    });
    cleanup.observe($('timeline-feed'),{childList:true,subtree:true});
    save.textContent='動画を保存';
    fallback.append('この端末で再生できない場合は、保存して動画アプリで開いてください。',document.createElement('br'),save);
    player.replaceWith(fallback);
    fallback.append(button);
   };
   player.src=source;
   button.replaceWith(player);
   observer.observe($('timeline-feed'),{childList:true,subtree:true});
   await player.play().catch(()=>{});
  }catch{
   button.classList.remove('km-video-thumb');
   button.textContent='動画を読み込めませんでした。再試行';
   button.disabled=false;
  }finally{
   button.removeAttribute('aria-busy');
   button.removeAttribute('aria-label');
  }
 };
 return button;
}
async function kmRemoveAttachment(path,bucket){
 if(!path)return;
 if(bucket===KM_POST_VIDEOS)window.kmDC.clearVideo();
 try{
  const {error}=await client.storage.from(bucket).remove([path]);
  if(error)throw error;
 }catch(error){console.warn('添付ファイルの削除:',error)}
}
function kmPaintImagePicker(){kmPaintVideoPicker();const box=$('km-img-compose');if(!box)return;const ok=window.kmIsAdmin||(window.kmWomenMember&&$('km-women-only')?.checked);box.classList.toggle('hide',!ok);if(!ok)kmClearImagePick()}
const kmIsHeif=file=>/^image\/hei[cf](?:-sequence)?$/i.test(file.type)||/\.hei[cf]$/i.test(file.name);
let kmPreparedImage=null;
function kmClearImagePick(){
 $('km-img-file').value='';
 kmPreparedImage=null;
 const img=$('km-img-preview-img');
 if(img.src?.startsWith('blob:'))URL.revokeObjectURL(img.src);
 img.removeAttribute('src');
 $('km-img-preview').classList.add('hide');
}
$('km-img-file').addEventListener('change',async()=>{
 const input=$('km-img-file'),file=input.files[0];
 const img=$('km-img-preview-img');
 if(img.src?.startsWith('blob:'))URL.revokeObjectURL(img.src);
 img.removeAttribute('src');
 $('km-img-preview').classList.add('hide');
 kmPreparedImage=null;
 if(!file)return;
 if(!file.type.startsWith('image/')&&!kmIsHeif(file)){
  timelineStatus('画像ファイルを選んでください');
  kmClearImagePick();
  return;
 }
 kmClearVideoPick();
 let preview=file;
 if(kmIsHeif(file)){
  timelineStatus('画像を準備中…');
  const jpeg=kmMakePostImage(file);
  kmPreparedImage={file,jpeg};
  try{preview=await jpeg}
  catch(error){
   if(input.files[0]===file){
    kmClearImagePick();
    timelineStatus('画像を開けませんでした。'+safeError(error));
   }
   return;
  }
  if(input.files[0]!==file)return;
  timelineStatus('');
 }
 img.src=URL.createObjectURL(preview);
 $('km-img-preview').classList.remove('hide');
});
$('km-img-remove').onclick=e=>{e.stopPropagation();kmClearImagePick()};
async function kmDecodePostImage(file){
 const img=new Image(),url=URL.createObjectURL(file);
 try{
  img.src=url;
  await img.decode();
  return img;
 }catch(error){
  if(!kmIsHeif(file))throw error;
 }finally{URL.revokeObjectURL(url)}
 // ブラウザで直接開けない場合だけ、端末内でHEIC・HEIFを読み込む。
 if(!window.HeicTo){
  await kmLoadMediaScript(
   'https://cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/iife/heic-to.js',
   'sha384-f0j56i/85T2+bZ9Y5sSaw7lvxHImEr3LuncAm2tNkfvJdhfcNBPj7ES//QWvXCYC'
  );
 }
 return window.HeicTo({blob:file,type:'bitmap'});
}
async function kmMakePostImage(file){
 if(!file.type.startsWith('image/')&&!kmIsHeif(file))throw Error('画像ファイルを選んでください');
 if(!file.size||file.size>50*1024*1024)throw Error('写真は50MB以下にしてください');
 const img=await kmDecodePostImage(file);
 try{
  if(img.width*img.height>100000000)throw Error('画像が大きすぎます');
  const scale=Math.min(1,1600/Math.max(img.width,img.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.width*scale));
  canvas.height=Math.max(1,Math.round(img.height*scale));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  for(const quality of [.82,.7,.55]){
   const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('画像変換に失敗しました')),'image/jpeg',quality));
   if(blob.type!=='image/jpeg')throw Error('このブラウザではJPEG画像に変換できません');
   if(blob.size<=3*1024*1024)return blob;
  }
  throw Error('圧縮しても3MBを超えました');
 }finally{img.close?.()}
}
const kmPostImageUrls=posts=>window.kmDC.photoUrls(client,current?.id,KM_POST_IMAGES,posts?.map(p=>p.image_path));
function kmPostImageEl(url){if(!url)return null;const a=document.createElement('a');a.className='km-post-img';a.href=url;a.target='_blank';a.rel='noopener';const img=document.createElement('img');img.src=url;img.alt='投稿画像';img.loading='lazy';img.decoding='async';a.append(img);return a}
$('timeline-submit').onclick=async()=>{
  const imgFile=(window.kmIsAdmin||(window.kmWomenMember&&$('km-women-only')?.checked))?$('km-img-file').files?.[0]:null;
  const videoFile=$('km-video-file').files[0];
  const videoType=videoFile&&kmVideoType(videoFile);
  if(videoFile&&!videoType){
   timelineStatus('50MB以下のMP4またはMOV動画を選んでください');
   return;
  }
  if(videoFile&&(!kmCanAttachVideo()||imgFile)){
   timelineStatus('動画は管理者の一般投稿に1本だけ添付できます');
   return;
  }
  const body=$('timeline-body').value.trim()||(imgFile?KM_IMAGE_ONLY:videoFile?KM_VIDEO_ONLY:'');
  if(!current||!body){timelineStatus('投稿内容を入力してください');return}
  if(/^【お題】[^\n]+$/.test(body)){timelineStatus('お題への回答を入力してください');return}
  const responseIntent=window.kmResponseIntent?.()||null;
  if(!window.kmWarnOk?.(body,current.id))return;
  const pollOn=!$('km-poll-compose').classList.contains('hide');
  const options=[...document.querySelectorAll('.km-poll-opt')].map(i=>i.value.trim()).filter(Boolean);
  if(pollOn){
   if(options.length<2||options.length>4){timelineStatus('アンケートの選択肢を2〜4つ入力してください');return}
   if(options.some(text=>[...text].length>40)){timelineStatus('アンケートの選択肢はそれぞれ40文字以内で入力してください');return}
   if(!options.every(text=>window.kmWarnOk(text)))return;
  }
  busy('timeline-submit',true);
  // 🌷 名前を出さずに相談する（女性だけの投稿になる。画像・アンケートは付けられない）
  if($('km-anon-post')?.checked&&!$('km-anon-row')?.classList.contains('hide')){
   if(imgFile||pollOn||window.kmQuoteId?.()){timelineStatus('匿名の相談には、画像・アンケート・引用は付けられません');busy('timeline-submit',false);return}
   try{const {error}=await client.rpc('kimetomo_anon_post',responseIntent?{p_body:body,p_response_intent:responseIntent}:{p_body:body});if(error)throw error;
    $('timeline-body').value='';window.kmResetResponseIntent?.();$('km-anon-post').checked=false;window.kmCloseCompose?.();await loadTimeline();timelineStatus('名前を出さずに相談しました')}
   catch(e){timelineStatus('相談できませんでした: '+safeError(e))}finally{busy('timeline-submit',false)}
   return}
  if(imgFile&&$('km-expire-24h')?.checked){timelineStatus('画像付きの投稿は、24時間で消える投稿にできません');busy('timeline-submit',false);return}
  let image_path=null,video_path=null,video_thumbnail=null;
  try{
   if(imgFile){timelineStatus('画像を送信中…');const blob=await (kmPreparedImage?.file===imgFile?kmPreparedImage.jpeg:kmMakePostImage(imgFile));image_path=current.id+'/'+crypto.randomUUID()+'.jpg';const {error:ue}=await client.storage.from(KM_POST_IMAGES).upload(image_path,blob,{contentType:'image/jpeg',upsert:false,cacheControl:'31536000'});if(ue){image_path=null;throw ue}}
   if(videoFile){
    timelineStatus('動画を送信中…');
    const extension=videoType==='video/quicktime'?'.mov':'.mp4';
    const path=current.id+'/'+crypto.randomUUID()+extension;
    const thumbnail=kmVideoThumbnail(videoFile).catch(()=>null);
    await kmUploadVideo(videoFile,path,videoType);
    video_thumbnail=await thumbnail;
    video_path=path;
    if(!kmCanAttachVideo()||$('km-video-file').files[0]!==videoFile||!path.startsWith(current?.id+'/')){
     await kmRemoveAttachment(video_path,KM_POST_VIDEOS);
     throw Error('動画の選択や投稿条件が変わりました。もう一度お試しください');
    }
   }
   const row={author_id:current.id,body};
   if(video_path)row.video_path=video_path;
   if(video_thumbnail)row.video_thumbnail=video_thumbnail;
   if(responseIntent)row.response_intent=responseIntent;
   if(image_path)row.image_path=image_path;
   if($('km-comments-off')?.checked)row.comments_off=true;
   if($('km-expire-24h')?.checked)row.expires_at=new Date(Date.now()+864e5).toISOString();
   if($('km-women-only')?.checked&&!$('km-women-only-row')?.classList.contains('hide'))row.women_only=true;
   if(window.kmQuoteId?.())row.quote_post_id=window.kmQuoteId();
   const {data:created,error}=await client.from('kimetomo_timeline_posts').insert(row).select('id').single();
   if(error){
    await kmRemoveAttachment(image_path,KM_POST_IMAGES);
    await kmRemoveAttachment(video_path,KM_POST_VIDEOS);
    throw error;
   }
   if(pollOn){
    const {error:pe}=await client.from('kimetomo_timeline_polls').insert({post_id:created.id,options});
    if(pe){
     const undone=await client.from('kimetomo_timeline_posts').delete().eq('id',created.id).eq('author_id',row.author_id).select('id').maybeSingle();
     if(undone.error||!undone.data){
      console.warn('アンケート作成後の投稿の取り消し:',undone.error,pe);
      await loadTimeline();
      timelineStatus('アンケートを保存できませんでした。タイムラインに投稿が残っている場合は、投稿の「⋯」から削除できます。');
      return;
     }
     await kmRemoveAttachment(image_path,KM_POST_IMAGES);
     await kmRemoveAttachment(video_path,KM_POST_VIDEOS);
     throw pe;
    }
   }
   $('timeline-body').value='';window.kmResetResponseIntent?.();if($('km-comments-off'))$('km-comments-off').checked=false;if($('km-expire-24h'))$('km-expire-24h').checked=false;if($('km-women-only'))$('km-women-only').checked=false;window.kmCloseCompose?.();document.querySelectorAll('.km-poll-opt').forEach(i=>i.value='');$('km-poll-compose').classList.add('hide');$('km-poll-toggle').textContent='📊 アンケート';kmClearImagePick();kmClearVideoPick();kmPaintVideoPicker();window.kmQuoteClear?.();
   await loadTimeline();window.kmRefreshTopicAnswers?.();timelineStatus('投稿しました');window.kmNotifyNudge?.()}
  catch(e){timelineStatus('投稿できません: '+safeError(e))}
  finally{busy('timeline-submit',false)}
};
$('timeline-reload').onclick=async e=>{
 const button=e.currentTarget;
 busy(button.id,true);
 const refreshTimeline=()=>{
  if(!kmConfirmTimelineRefresh())return false;
  try{window.kmTopicNext?.()}catch{}
  return loadTimeline();
 };
 try{
  const result=await (window.kmRefreshPage?.(refreshTimeline)??refreshTimeline());
  if(result==='reloading')return;
  if(result==='version-check-failed')timelineStatus('最新版を確認できませんでした。もう一度お試しください。');
 }catch{
  timelineStatus('更新できませんでした。もう一度お試しください。');
 }
 busy(button.id,false);
};
$('km-poll-toggle').onclick=()=>{const c=$('km-poll-compose');c.classList.toggle('hide');$('km-poll-toggle').textContent=c.classList.contains('hide')?'📊 アンケート':'✕ アンケート'};

let activeRoom='';
let kmRoomsLoadVersion=0;
async function loadRooms({fresh=false}={}){const uid=current?.id;if(!uid)return;const version=++kmRoomsLoadVersion;/* 入っているルームは端末に10分覚える（パソコンも同じ）。新しく入った部屋（kmChatTargetRoom）が無ければ読み直す */const kmRk='rooms-'+uid;if(fresh)window.kmDC?.del(kmRk);let kmRc=window.kmDC?.get(kmRk,600e3);if(kmRc&&window.kmChatTargetRoom&&!kmRc.ids.map(String).includes(String(window.kmChatTargetRoom)))kmRc=null;const {data,error}=kmRc?{data:kmRc.ids.map(room_id=>({room_id})),error:null}:await client.from('circle_room_members').select('room_id').eq('user_id',uid);if(current?.id!==uid||version!==kmRoomsLoadVersion)return;if(error){note('ルーム取得エラー: '+safeError(error),'error');return}const select=document.createElement('select');const ids=(data||[]).map(x=>x.room_id);if(!ids.length){const o=document.createElement('option');o.textContent='まだ参加中のルームがありません';o.value='';select.append(o);$('media-send')&&($('media-send').disabled=true);$('chat-send').disabled=true;const c=$('chat-room');c.replaceChildren();const opt=document.createElement('option');opt.textContent='ルームがありません';c.append(opt);$('chat-feed').textContent='共通チャットへの参加状態を確認してください。';await leaveChat();return}const {data:rooms,error:roomError}=kmRc?{data:kmRc.rooms,error:null}:await client.from('circle_rooms').select('id,name,women_only').in('id',ids);if(current?.id!==uid||version!==kmRoomsLoadVersion)return;if(roomError){note(safeError(roomError),'error');return}if(!kmRc)window.kmDC?.set(kmRk,{ids,rooms:rooms||[]});window.kmLiveSetChatRooms?.((rooms||[]).map(r=>r.id),uid);window.kmWomenRooms=new Set((rooms||[]).filter(r=>r.women_only).map(r=>String(r.id)));roomNames=Object.fromEntries((rooms||[]).map(r=>[r.id,r.name]));{const one=(rooms||[]).length<=1;$('chat-room').style.display=one?'none':'';document.querySelector('label[for="chat-room"]').style.display=one?'none':''}const chatSelect=$('chat-room');chatSelect.replaceChildren();for(const r of rooms||[]){const c=document.createElement('option');c.value=r.id;c.textContent=r.name;chatSelect.append(c);const o=document.createElement('option');o.value=r.id;o.textContent=r.name;select.append(o)}$('media-send')&&($('media-send').disabled=false);if(window.kmChatTargetRoom&&ids.map(String).includes(window.kmChatTargetRoom)){activeRoom=window.kmChatTargetRoom;window.kmChatTargetRoom=null}select.value=ids.map(String).includes(String(activeRoom))?activeRoom:select.options[0]?.value||'';activeRoom=select.value;chatSelect.value=activeRoom;$('chat-send').disabled=false;await loadMedia();if(window.kmActiveTab==='chat')await loadChat()}
async function loadMedia(){/* チャットの画像共有は廃止したので何もしない */}

async function loadRequests(){
  // 登録制（承認なし）なので参加申請の一覧は使わない。管理者メニューだけ準備する
  await setupRoomAdmin();
  // メンバー一覧（BAN）は、管理者メニューの「メンバー管理（BAN）」を開いたときだけ読む（js/admin-ban.js）
}

function leaveChat(){
 clearTimeout(kmChatLiveTimer);kmChatLiveTimer=null;
 kmChatLiveRows.clear();
 window.kmLiveSetChatRooms?.([],current?.id);
}
const kmChatLiveRows=new Map();
let kmChatLiveTimer=null;
window.addEventListener('km-live-chat',event=>{
 const row=event.detail,room=$('chat-room').value;
 if(!current||document.hidden||window.kmActiveTab!=='chat'||String(row?.room_id)!==room)return;
 kmChatLiveRows.set(row.id,row);
 if(kmChatLiveTimer)return;
 const uid=current.id;
 kmChatLiveTimer=setTimeout(()=>{
  kmChatLiveTimer=null;
  const rows=[...kmChatLiveRows.values()];kmChatLiveRows.clear();
  if(current?.id===uid&&window.kmActiveTab==='chat'&&!document.hidden&&$('chat-room').value===room)loadChat({inc:true,rows});
 },1000);
});
window.addEventListener('km-live-chat-ready',()=>{
 if(!document.hidden&&window.kmActiveTab==='chat'&&kmChatHistory?.room===$('chat-room').value)loadChat({inc:true,keepPosition:true});
});
setInterval(()=>{
 if(!document.hidden&&window.kmActiveTab==='chat'&&!window.kmChatLiveOk)loadChat({inc:true,keepPosition:true});
},60000);
  // チャットに表示する名前と写真（5分間は読み直さない）
  let kmChatProfiles=new Map(),kmChatProfilesAt=0;
  async function kmChatAuthors(ids){
    const missing=ids.filter(id=>!kmChatProfiles.has(id));
    if(missing.length||Date.now()-kmChatProfilesAt>300000){
      const fetched=await timelineReadAuthors(Date.now()-kmChatProfilesAt>300000?ids:missing);
      if(Date.now()-kmChatProfilesAt>300000){kmChatProfiles=new Map();kmChatProfilesAt=Date.now()}
      fetched.forEach((v,k)=>kmChatProfiles.set(k,v));
    }
    return kmChatProfiles;
  }
  // 新着メッセージのときは、増えた分だけ読み込む（毎回50件を読み直さない＝通信量を減らす）
  const KM_CHAT_PAGE=50;
  let kmChatCache={room:null,uid:null,msgs:[],reacts:new Map(),at:0},kmChatHistory=null,kmChatRenderSequence=0;
  const kmCompareChatMessages=(a,b)=>a.created_at.localeCompare(b.created_at)||String(a.id).localeCompare(String(b.id));
  async function kmLoadOlderChat(history,cursor,button){
    if(history.loading||history!==kmChatHistory||history.uid!==current?.id||$('chat-room').value!==history.room)return;
    history.loading=true;button.disabled=true;button.textContent='読み込み中…';
    try{
      const {data,error}=await client.from('circle_messages').select('id,sender_id,body,created_at,reply_to').eq('room_id',history.room)
        .or('created_at.lt.'+cursor.created_at+',and(created_at.eq.'+cursor.created_at+',id.lt.'+cursor.id+')')
        .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(KM_CHAT_PAGE);
      if(error)throw error;
      const earlier=data||[];
      const reacts=await kmFetchChatReactions(earlier.map(m=>m.id));
      if(history!==kmChatHistory||history.uid!==current?.id||$('chat-room').value!==history.room)return;
      for(const row of earlier)history.rows.set(row.id,row);
      for(const [id,list] of reacts)history.reacts.set(id,list);
      history.more=earlier.length===KM_CHAT_PAGE;
      history.cursor=earlier[earlier.length-1]||cursor;
      history.loading=false;
      await loadChat({inc:true,keepPosition:true});
    }catch(e){if(history===kmChatHistory)kmChatNotice('前のメッセージを読み込めませんでした: '+safeError(e),'error')}
    finally{history.loading=false;button.disabled=false;button.textContent='↑ 前のメッセージを見る'}
  }
  async function loadChat(opts){
    const room=$('chat-room').value,target=$('chat-feed');if(!room||!current)return;kmPaintChatPhoto();
    const uid=current.id;
    if(kmChatHistory?.room!==room||kmChatHistory.uid!==uid)kmChatHistory={room,uid,rows:new Map(),reacts:new Map(),liveRows:new Map(),cursor:null,more:true,loading:false};
    const history=kmChatHistory;
    const renderSequence=++kmChatRenderSequence;
    const canRender=()=>renderSequence===kmChatRenderSequence&&history===kmChatHistory&&current?.id===uid&&$('chat-room').value===room;
    const sameCache=kmChatCache.room===room&&kmChatCache.uid===uid;
    const previous=sameCache?kmChatCache:null;
    const kmForceBottom=window.kmChatForceBottom;window.kmChatForceBottom=false;
    let kmInc=!!opts?.inc&&sameCache&&kmChatCache.msgs.length>0&&Date.now()-kmChatCache.at<5*60000;
    // 端末に覚えたこのルームのメッセージ（10分以内に全部読んだもの）があれば、それを土台に新しい分だけ読む（パソコンも同じ）
    // スタンプを押したときなどは opts.full で全部読み直す
    const kmDcKey='chat-'+uid+'-'+room;
    if(!kmInc&&!opts?.full){const c=window.kmDC?.get(kmDcKey,600e3);if(c?.msgs?.length&&Date.now()-c.full<600e3){kmChatCache={room,uid,msgs:c.msgs,reacts:new Map(c.reacts||[]),at:c.full,since:c.since};kmInc=true}}
    const base=kmChatCache;
    // since＝Supabase から読んだ中でいちばん新しい時刻（リアルタイムで届いた分では進めない＝取りこぼしを次に拾う）
    const kmLast=kmInc?(kmChatCache.since||kmChatCache.msgs.reduce((m,x)=>x.created_at>m?x.created_at:m,'')):'';
    // リアルタイムで届いた中身があれば、それをそのまま使う（新しいメッセージにはまだリアクションがないので、それも聞かない）
    if(kmInc&&Array.isArray(opts?.rows))for(const row of opts.rows){
      if(row?.id&&row.created_at&&String(row.room_id)===room){
        const {id,sender_id,body,created_at,reply_to}=row;
        history.liveRows.set(id,{id,sender_id,body,created_at,reply_to:reply_to||null});
      }
    }
    const kmRows=kmInc&&Array.isArray(opts?.rows)&&history.liveRows.size?[...history.liveRows.values()]:null;
    const [messages,media]=await Promise.all([
      kmRows?Promise.resolve({data:kmRows,error:null}):kmInc?client.from('circle_messages').select('id,sender_id,body,created_at,reply_to').eq('room_id',room).gt('created_at',kmLast).order('created_at',{ascending:true}).limit(KM_CHAT_PAGE)
           :client.from('circle_messages').select('id,sender_id,body,created_at,reply_to').eq('room_id',room).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(KM_CHAT_PAGE),
      window.kmWomenRooms?.has(String(room))?client.from('circle_media').select('id,sender_id,object_path,created_at').eq('room_id',room).order('created_at',{ascending:false}).limit(30):Promise.resolve({data:[],error:null})
    ]);
    if(!canRender())return;
    if(messages.error){kmChatNotice('チャット取得失敗: '+safeError(messages.error),'error');return}
    if(kmInc&&!kmRows&&messages.data?.length===KM_CHAT_PAGE)return loadChat({full:true,keepPosition:true});
    if(kmInc){
      const seen=new Set(base.msgs.map(m=>m.id));const fresh=(messages.data||[]).filter(m=>!seen.has(m.id));
      const freshReacts=fresh.length&&!kmRows?await kmFetchChatReactions(fresh.map(m=>m.id)):new Map();
      for(const [k,v] of freshReacts)base.reacts.set(k,v);
      messages.data=[...base.msgs,...fresh].sort((a,b)=>kmCompareChatMessages(b,a)).slice(0,KM_CHAT_PAGE);
    }
    if(!canRender())return;
    const recent=messages.data||[],oldest=recent[recent.length-1];
    if(!oldest){history.rows.clear();history.reacts.clear();history.cursor=null;history.more=true}
    if(history.cursor&&oldest){
      // 新着で最新50件から外れた、すでに表示していた文も過去の履歴へつなぐ。
      for(const row of previous?.msgs||[])if(kmCompareChatMessages(row,oldest)<0){
        history.rows.set(row.id,row);
        if(previous.reacts.has(String(row.id)))history.reacts.set(String(row.id),previous.reacts.get(String(row.id)));
      }
    }
    if(recent.length>=KM_CHAT_PAGE&&media.data?.length)media.data=media.data.filter(x=>x.created_at>=oldest.created_at);
    const latestItems=[...recent.map(x=>({...x,type:'text'})),...(media.error?[]:(media.data||[])).map(x=>({...x,type:'media'}))];
    const recentIds=new Set(recent.map(row=>row.id));
    const older=[...history.rows.values()].filter(row=>!recentIds.has(row.id));
    const items=[...older.map(x=>({...x,type:'text'})),...latestItems].sort(kmCompareChatMessages);
    // 返信の元のメッセージ（画面にないものだけ読む。js/chat-reply.js）
    const kmParents=window.kmChatReplyParents?await window.kmChatReplyParents([...older,...recent]).catch(()=>new Map()):new Map();
    const [recentReacts,profiles]=await Promise.all([
      kmInc?Promise.resolve(base.reacts):kmFetchChatReactions(recent.map(m=>m.id)),
      kmChatAuthors([...new Set([...items.map(i=>i.sender_id),...[...kmParents.values()].filter(Boolean).map(p=>p.sender_id)])])
    ]);
    // 女性だけの部屋では、管理者の名前の横に👑を出す
    const kmRoomAdmins=window.kmWomenRooms?.has(String(room))?await kimetomoFetchAdmins(client):null;
    if(!canRender())return;
    const recentMap=new Map([...recentReacts].filter(([id])=>recentIds.has(id)));
    const kmReacts=new Map([...history.reacts,...recentMap]);
    kmChatCache={room,uid,msgs:recent,reacts:recentMap,at:kmInc?base.at:Date.now(),since:kmRows?base.since:recent.reduce((m,x)=>x.created_at>m?x.created_at:m,kmInc?base.since||'':'')};
    for(const row of kmRows||recent)history.liveRows.delete(row.id);
    window.kmDC?.set(kmDcKey,{msgs:recent,reacts:[...recentMap],full:kmChatCache.at,since:kmChatCache.since});
    for(let i=items.length-1;i>=0;i--)if(kmBlocked.has(items[i].sender_id))items.splice(i,1);
    if(!current)return;
    const kmSameRoom=target.dataset.kmRoom===room;
    const kmOpenPickers=kmSameRoom?new Set([...target.querySelectorAll('.km-chat-picker:not(.hide)')]
      .map(picker=>picker.closest('[data-km-msg]')?.dataset.kmMsg).filter(Boolean)):new Set();
    const kmPrevTop=target.scrollTop;
    const kmNearBottom=!opts?.keepPosition&&(kmForceBottom||!kmSameRoom||!target.childElementCount||
      (!kmOpenPickers.size&&target.scrollHeight-kmPrevTop-target.clientHeight<80));
    const kmTop=target.getBoundingClientRect().top;
    const kmAnchor=kmSameRoom&&!kmNearBottom?[...target.querySelectorAll('[data-km-msg]')].find(el=>el.getBoundingClientRect().bottom>kmTop):null;
    const kmAnchorY=kmAnchor?.getBoundingClientRect().top;
    const view=document.createDocumentFragment();
    const cursor=history.cursor||oldest;
    if(cursor&&history.more&&(history.cursor||recent.length===KM_CHAT_PAGE)){
      const more=kmBtn(history.loading?'読み込み中…':'↑ 前のメッセージを見る',()=>kmLoadOlderChat(history,cursor,more),'ghost full');
      more.disabled=history.loading;view.append(more);
    }
    if(!items.length){const empty=document.createElement('p');empty.textContent='表示できるメッセージはありません。';view.append(empty)}
    let lastDate='';
    for(const item of items){
      const at=new Date(item.created_at);
      const day=at.toLocaleDateString('ja-JP',{year:'numeric',month:'long',day:'numeric'});
      if(day!==lastDate){const d=document.createElement('div');d.className='chat-date';d.textContent=day;view.append(d);lastDate=day}
      const mine=item.sender_id===uid;
      const profile=profiles.get(item.sender_id)||{name:mine?'自分':'メンバー'};
      const row=document.createElement('div');row.className='chat-message'+(mine?' mine':'');if(item.type==='text'){row.dataset.kmMsg=item.id;row.dataset.kmName=mine?'自分':(profile.name||'メンバー')}
      const avatar=document.createElement('div');avatar.className='chat-avatar'+(window.kmRingClass?window.kmRingClass(item.sender_id,kmIsAdminId(item.sender_id)):(kmIsAdminId(item.sender_id)?' km-admin-ring':''));if(!mine)avatar.dataset.kmPresence=item.sender_id;
      avatar.textContent=(profile.name||'友').slice(0,1);
      if(profile.path){
        const img=document.createElement('img');img.alt='';
        const letter=avatar.firstChild;
        img.addEventListener('load',()=>letter.remove(),{once:true});
        kmPaintSmallAvatar(img,profile.path,()=>img.remove());
        avatar.append(img);
      }
      const content=document.createElement('div');content.className='chat-content';
      if(!mine){const name=document.createElement('div');name.className='chat-sender';name.textContent=profile.name||'メンバー';name.dataset.kmUid=item.sender_id;{const kmB=kimetomoBadge(item.sender_id,kmRoomAdmins);if(kmB)name.append(kmB)}content.append(name);
        // アイコンや名前を押すと、プロフィール（個人チャットへのボタン付き）を開く
        const openProfile=async()=>{const admins=await kimetomoFetchAdmins(client);kmOpenMemberProfile(item.sender_id,profile,admins.has(item.sender_id))};
        for(const el of [avatar,name]){
          el.setAttribute('role','button');el.tabIndex=0;el.setAttribute('aria-label',(profile.name||'メンバー')+'のプロフィールを開く');el.classList.add('km-tappable');el.onclick=openProfile;
          el.onkeydown=event=>{if(event.key!=='Enter'&&event.key!==' ')return;event.preventDefault();if(!event.repeat)el.click()};
        }}
      const bubble=document.createElement('div');bubble.className='chat-bubble';
      if(item.type==='text'){
        const kmQ=window.kmChatReplyQuote?.(item,kmParents,profiles,kmBlocked,uid);if(kmQ)bubble.append(kmQ);
        const body=document.createElement('div');kmLinkify(body,item.body);bubble.append(body);
        kmAppendChatReactions(bubble,item,kmReacts);
        if(kmOpenPickers.has(String(item.id)))bubble.querySelector('.km-chat-picker')?.classList.remove('hide');
      }else{
        const url=await kmChatMediaUrl(item.object_path);if(!canRender())return;if(!url)continue;
        const el=document.createElement('img');el.src=url;el.alt='送られた写真';el.className='km-chat-photo';el.title='押すと大きく表示';
        const t0=Date.now();el.onload=()=>{if(el.isConnected&&kmNearBottom&&Date.now()-t0<4000)target.scrollTop=target.scrollHeight};
        el.onclick=()=>window.open(url,'_blank','noopener');bubble.append(el);
        if(mine||window.kmIsAdmin)bubble.append(kmBtn(mine?'🗑 削除':'🛡 削除',()=>kmDeleteChatPhoto(item),'ghost km-chat-photo-del'));
      }
      const time=document.createElement('div');time.className='chat-time';time.textContent=at.toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'});
      content.append(bubble,time);row.append(avatar,content);view.append(row);
    }
    if(!canRender())return;
    target.dataset.kmRoom=room;target.replaceChildren(view);
    // 保存する既読には、新しい50件の範囲だけを使う。
    window.kmChatMarkSeen?.(latestItems,room);
    window.kmDecorateMoods?.();
    target.scrollTop=kmNearBottom?target.scrollHeight:kmPrevTop;
    if(kmAnchor){const next=target.querySelector('[data-km-msg="'+CSS.escape(kmAnchor.dataset.kmMsg)+'"]');if(next)target.scrollTop+=next.getBoundingClientRect().top-kmAnchorY}
    window.kmChatAfterRender?.(latestItems.filter(item=>!kmBlocked.has(item.sender_id)),kmNearBottom);
    if(window.kmChatFocusMsg){if(window.kmChatFocusMessage?.(window.kmChatFocusMsg))window.kmChatFocusMsg=null;else if(!window.kmChatTargetRoom||String(window.kmChatTargetRoom)===String(room)){window.kmChatFocusMsg=null;kmChatNotice('その返信は、今の画面にありません。「前のメッセージを見る」から探せます。')}}
  }
// 女性だけの部屋のチャットでだけ、写真を送れる（DB 側も同じ制限：supabase/women_room_chat_images.sql）
const kmChatMediaUrls=new Map();
async function kmChatMediaUrl(path){const c=kmChatMediaUrls.get(path);if(c&&Date.now()-c.at<50*60000)return c.url;const {data,error}=await client.storage.from('circle-private-media').createSignedUrl(path,3600);if(error)return null;kmChatMediaUrls.set(path,{url:data.signedUrl,at:Date.now()});return data.signedUrl}
function kmPaintChatPhoto(){$('chat-photo-btn')?.classList.toggle('hide',!window.kmWomenRooms?.has(String($('chat-room').value||''))||window.kmWomenProbation>0)}
function kmChatNotice(message,kind=''){
 const status=$('km-chat-notice');
 status.textContent=message;
 status.className=message?'notice '+kind:'hide';
 window.kmChatFit?.();
}
window.kmChatNotice=kmChatNotice;
async function kmDeleteChatPhoto(item){if(!confirm('この写真を削除しますか？（元に戻せません）'))return;try{const {data,error}=await client.from('circle_media').delete().eq('id',item.id).select('id');if(error)throw error;if(!data?.length)throw Error('削除できる権限がありません');await client.storage.from('circle-private-media').remove([item.object_path]);kmChatMediaUrls.delete(item.object_path);await loadChat()}catch(e){note('写真を削除できませんでした: '+safeError(e),'error')}}
async function sendChatPhoto(file){const room=$('chat-room').value;if(!room||!file||!current||!window.kmWomenRooms?.has(String(room))||window.kmWomenProbation>0)return;const {data:left,error:le}=await client.rpc('kimetomo_chat_photos_left');if(!le&&left<=0){kmChatNotice('写真は1日5枚までです。明日（日本時間の0時すぎ）にまた送れます。','error');return}if(!confirm('この写真をチャットに送りますか？'+(le?'':'（今日はあと'+left+'枚）')))return;busy('chat-photo-btn',true);kmChatNotice('写真を送信中…');try{const blob=await kmMakePostImage(file);const path=room+'/'+current.id+'/'+crypto.randomUUID()+'.jpg';const {error:ue}=await client.storage.from('circle-private-media').upload(path,blob,{contentType:'image/jpeg',upsert:false});if(ue)throw ue;const {error}=await client.from('circle_media').insert({room_id:room,sender_id:current.id,object_path:path,mime_type:'image/jpeg',file_size:blob.size});if(error){await client.storage.from('circle-private-media').remove([path]);throw error}window.kmChatForceBottom=true;kmChatNotice('');await loadChat()}catch(e){const m=String(e?.message||'');kmChatNotice(m.includes('1日5枚')?m:'写真を送れませんでした: '+safeError(e),'error')}finally{busy('chat-photo-btn',false)}}
let kmChatSending=false; // 送っている間に Enter を続けて押しても、同じ文を重ねて送らない
async function sendChat(){if(kmChatSending)return;const room=$('chat-room').value,raw=$('chat-text').value,body=raw.trim();if(!room||!body)return;if(!window.kmWarnOk?.(body,current.id))return;kmChatSending=true;busy('chat-send',true);kmChatNotice('');try{const row={room_id:room,sender_id:current.id,body};const rt=window.kmChatReplyId?.();if(rt)row.reply_to=rt;const {error}=await client.from('circle_messages').insert(row);if(error)throw error;{const v=$('chat-text').value;if(v.startsWith(raw))$('chat-text').value=v.slice(raw.length)}window.kmChatReplyDone?.();window.kmChatForceBottom=true;await loadChat({inc:true})}catch(e){kmChatNotice('送信失敗: '+safeError(e),'error')}finally{kmChatSending=false;busy('chat-send',false)}}

let roomAdminReady = false;

async function setupRoomAdmin() {
  if (roomAdminReady) {
    await refreshRoomAdmin();
    return;
  }

  const admin = $('admin');
  if (!admin) return;

  const panel = document.createElement('details');
  panel.id = 'km-room-fold';
  panel.className = 'km-fold';

  panel.innerHTML = `
      <summary><span class="km-fold-title">💬 チャットルーム管理<span class="small">ルームの作成・削除・メンバー追加</span></span></summary>
      <label for="new-room-name">新しいルーム名</label>
      <input id="new-room-name" maxlength="60" placeholder="例：ゲーム部屋">
      <button id="create-room-btn" class="full">ルームを作成</button>
      <details class="km-subfold">
        <summary>メンバーをルームに追加</summary>
        <label for="admin-room-select">追加先のルーム</label>
        <select id="admin-room-select" style="width:100%;padding:13px;border-radius:12px;background:var(--km-paper);color:var(--km-ink);border:1px solid var(--km-control-line)"></select>
        <label for="admin-user-select">追加するメンバー</label>
        <select id="admin-user-select" style="width:100%;padding:13px;border-radius:12px;background:var(--km-paper);color:var(--km-ink);border:1px solid var(--km-control-line)"></select>
        <button id="add-room-member-btn" class="full">メンバーを追加</button>
      </details>
      <details id="delete-room-fold" class="km-subfold danger hide">
        <summary>チャットルームの削除</summary>
        <p class="small">削除するとルーム・参加情報・メッセージが消え、元に戻せません。「みんなのチャット」と女性だけの部屋は削除できません。</p>
        <label for="delete-room-select">削除するルーム</label>
        <select id="delete-room-select" style="width:100%;padding:13px;border-radius:12px;background:var(--km-paper);color:var(--km-ink);border:1px solid var(--km-danger)"></select>
        <button id="delete-room-btn" class="danger full" type="button">選択したルームを削除</button>
        <p id="delete-room-status" class="small" role="status"></p>
      </details>
  `;

  admin.insertBefore(panel, $('km-support-fold'));
  roomAdminReady = true;

  $('create-room-btn').onclick = async () => {
    const name = $('new-room-name').value.trim();

    if (!name) {
      note('ルーム名を入力してください', 'error');
      return;
    }

    const btn = $('create-room-btn');
    busy('create-room-btn', true);

    try {
      const { data, error } = await client.rpc(
        'circle_create_room',
        { p_name: name }
      );

      if (error) throw error;

      $('new-room-name').value = '';

      note(
        'ルームを作成しました',
        'success'
      );

      await refreshRoomAdmin();
      await loadRooms({fresh:true});

    } catch (e) {
      note(
        'ルーム作成失敗: ' + safeError(e),
        'error'
      );
    } finally {
      btn.disabled = false;
    }
  };

  $('add-room-member-btn').onclick = async () => {
    const room = $('admin-room-select').value;


    const user = $('admin-user-select').value;

    if (!room || !user) {
      note(
        'ルームと友達を選択してください',
        'error'
      );
      return;
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user)) {
      note('ユーザーIDの形式が正しくありません', 'error');
      return;
    }

    busy('add-room-member-btn', true);

    try {
      const { error } = await client.rpc(
        'circle_add_member',
        {
          p_room: room,
          p_user: user
        }
      );

      if (error) throw error;


      note(
        'メンバーを追加しました',
        'success'
      );

      await loadRooms({fresh:true});
      await refreshRoomAdmin();

    } catch (e) {
      note(
        'メンバー追加失敗: ' + safeError(e),
        'error'
      );
    } finally {
      busy('add-room-member-btn', false);
    }
  };

  $('delete-room-btn').onclick = async () => {
    const select = $('delete-room-select');
    const roomId = select.value;
    const roomName = select.selectedOptions[0]?.textContent || '';
    const status = $('delete-room-status');
    if (!roomId || !roomName || roomName === 'みんなのチャット') {
      status.textContent = '削除可能なルームを選んでください';
      return;
    }
    const typed = prompt('ルーム「' + roomName + '」を削除します。\n確認のため、ルーム名を正確に入力してください。\n投稿履歴も削除されます。');
    if (typed !== roomName) {
      status.textContent = 'キャンセルしました（ルーム名が一致しません）';
      return;
    }
    if (!confirm('【最終確認】「' + roomName + '」を完全に削除しますか？\nこの操作は取り消せません。')) return;
    busy('delete-room-btn', true);
    status.textContent = '削除中…';
    try {
      const { error } = await client.rpc('kimetomo_admin_delete_room', {
        p_room: roomId,
        p_confirm_name: roomName
      });
      if (error) throw error;
      status.textContent = '「' + roomName + '」を削除しました';
      await refreshRoomAdmin();
      await loadRooms({fresh:true});
    } catch (e) {
      status.textContent = '削除できませんでした: ' + safeError(e);
    } finally {
      busy('delete-room-btn', false);
    }
  };

  $('km-room-fold').addEventListener('toggle', () => { if ($('km-room-fold').open) refreshRoomAdmin(); });

  await refreshRoomAdmin();
}

async function refreshRoomAdmin() {
  if (!roomAdminReady || !current) return;

  const roomSelect = $('admin-room-select');
  const deleteSelect = $('delete-room-select');
  const userSelect = $('admin-user-select');

  const previousRoom = roomSelect.value;
  const previousDeleteRoom = deleteSelect.value;
  const previousUser = userSelect.value;

  roomSelect.replaceChildren();
  deleteSelect.replaceChildren();
  userSelect.replaceChildren();
  show('delete-room-fold',false);
  $('delete-room-btn').disabled=true;

  try {
    const { data: rooms, error: roomError } =
      await client
        .from('circle_rooms')
        .select('id,name,women_only')
        .order('name');

    if (roomError) throw roomError;

    for (const room of rooms || []) {
      const option = document.createElement('option');
      option.value = room.id;
      option.textContent = room.name;
      roomSelect.append(option);
      if (room.name !== 'みんなのチャット' && room.women_only === false) {
        const del = document.createElement('option');
        del.value = room.id;
        del.textContent = room.name;
        deleteSelect.append(del);
      }
    }
    $('delete-room-btn').disabled = deleteSelect.options.length === 0;
    show('delete-room-fold',deleteSelect.options.length>0);
    if (previousDeleteRoom && [...deleteSelect.options].some(o => o.value === previousDeleteRoom)) {
      deleteSelect.value = previousDeleteRoom;
    }

    if (previousRoom &&
        [...roomSelect.options].some(
          o => o.value === previousRoom
        )) {
      roomSelect.value = previousRoom;
    }

  } catch (e) {
    note(
      'ルーム一覧取得失敗: ' + safeError(e),
      'error'
    );
  }

  try {
    // 承認済みメンバーの一覧（選ぶ欄用）は、端末に10分覚えておく（js/device-cache.js）
    let users = window.kmDC?.get('approved-users', 600e3), userError = null;
    if (!users) {
      // Supabase は1回に1000行までしか返さないので、1000人ずつ分けて全員ぶん読む
      users = [];
      for (let from = 0; ; from += 1000) {
        const r = await client
          .from('circle_profiles')
          .select('user_id,display_name,status')
          .eq('status', 'approved')
          .order('display_name')
          .order('user_id')
          .range(from, from + 999);
        if (r.error) { userError = r.error; break; }
        users.push(...(r.data || []));
        if ((r.data || []).length < 1000) break;
      }
      if (!userError) window.kmDC?.set('approved-users', (users || []).map(u => ({ user_id: u.user_id, display_name: u.display_name })));
    }

    if (userError) throw userError;

    for (const user of users || []) {
      const option = document.createElement('option');
      option.value = user.user_id;
      option.textContent =
        user.display_name || user.user_id;
      userSelect.append(option);
    }

    if (previousUser &&
        [...userSelect.options].some(
          o => o.value === previousUser
        )) {
      userSelect.value = previousUser;
    }

  } catch (e) {
    note(
      'メンバー一覧を取得できません。詳細: ' +
      safeError(e),
      'error'
    );
  }
}

$('chat-room').onchange=async()=>{activeRoom=$('chat-room').value;clearTimeout(kmChatLiveTimer);kmChatLiveTimer=null;kmChatLiveRows.clear();await loadMedia();await loadChat()};$('chat-send').onclick=sendChat;$('chat-photo-btn').onclick=()=>$('chat-photo-file').click();$('chat-photo-file').onchange=()=>{const f=$('chat-photo-file').files?.[0];$('chat-photo-file').value='';if(f)sendChatPhoto(f)};$('chat-text').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();sendChat()}});/* チャットへの画像送信は廃止 */void 0;$('tab-login').onclick=()=>authMode('login');$('tab-signup').onclick=()=>authMode('signup');$('auth-submit').onclick=async()=>{if(kmSubmitting)return;kmSubmitting=true;busy('auth-submit',true);try{await submit()}finally{kmSubmitting=false;busy('auth-submit',false)}};$('km-pw-toggle').onclick=()=>{const show=$('password').type==='password';for(const id of ['password','password2'])$(id).type=show?'text':'password';$('km-pw-toggle').textContent=show?'🙈':'👁';$('km-pw-toggle').setAttribute('aria-label',show?'パスワードを隠す':'パスワードを表示')};$('logout').onclick=async()=>{
 if(!confirm('この端末からログアウトしますか？'))return;
 const button=$('logout'),status=$('km-logout-status');
 button.disabled=true;status.textContent='';
 try{
  window.kmPresence?.away()?.catch(e=>console.warn('離席の通知:',e));
  await kmPushForget();
  const {error}=await client.auth.signOut({scope:'local'});
  if(error)throw error;
  note('ログアウトしました');
 }catch(e){status.textContent='ログアウトの処理を完了できませんでした: '+safeError(e)}
 finally{button.disabled=false}
};$('refresh').onclick=()=>sync(kmPendingUser);
// 公開用の接続情報だけで自動接続。DM画面との設定共有も維持する。
const PUBLIC_SUPABASE_URL='https://hazcwbczsswjptvblpwt.supabase.co';
const PUBLIC_SUPABASE_KEY='sb_publishable_48ekGbMoWNgl7Wx9ehUYGQ_INqlWzv4';
authMode('login');
try{const last=localStorage.getItem('km-last-username');if(last&&!$('km-username').value){$('km-username').value=last;if(mode==='login')$('km-last-hint').style.display=''}}catch{}$('km-username').addEventListener('input',()=>{$('km-last-hint').style.display='none'});
// ページ内のほかのスクリプト（アンケート・スタンプ・気分など）が読み込まれてから接続を始める
const kmStart=()=>{try{
 if(!PUBLIC_SUPABASE_KEY.startsWith('sb_publishable_')) throw Error('公開用Supabaseキーを確認してください');
 localStorage.setItem('kimetomo_supabase',JSON.stringify({url:PUBLIC_SUPABASE_URL,key:PUBLIC_SUPABASE_KEY}));
 configure(PUBLIC_SUPABASE_URL,PUBLIC_SUPABASE_KEY);
}catch(e){show('auth',false);note('接続に失敗しました: '+safeError(e),'error')}};
const kmGo=async()=>{if(await window.kmMaintenanceCheck)return;kmStart()};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',kmGo,{once:true});else kmGo();
})();
