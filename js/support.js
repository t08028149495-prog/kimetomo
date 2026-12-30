
/* 💝 応援（PayPay）の表示と、管理者による設定 */
(function(){
 const panel=document.getElementById('support-panel'),link=document.getElementById('km-support-link');
 const input=document.getElementById('km-support-url'),save=document.getElementById('km-support-save'),msg=document.getElementById('km-support-msg'),state=document.getElementById('km-support-state');
 const adminFold=document.getElementById('km-support-fold');
 const ok=u=>/^https:\/\/([a-z0-9-]+\.)*paypay\.ne\.jp\//i.test(u||'');
 async function readSupport(api){
  const f=()=>api.from('kimetomo_app_settings').select('value,updated_at').eq('key','support_paypay_url').maybeSingle();
  const {data,error}=await (window.kmDC?window.kmDC.setting('support_paypay_url',f):f());
  if(error)return null;
  const url=data?.value||'';
  // Myコードのリンクは保存から14日で期限切れになるので、切れたらメンバーには表示しない
  const exp=data?.updated_at?new Date(data.updated_at).getTime()+14*86400000:0;
  const expired=!!exp&&Date.now()>exp;
  const daysLeft=exp?Math.ceil((exp-Date.now())/86400000):null;
  return {url,expired,daysLeft};
 }

 // 表示名は変更・重複できるため、れおなのアカウントIDと管理者バッジで判定する。
 const reonaId='35dee6ec-61a5-44d1-8c31-3e3b9f5ab1b5';
 window.kmProfileSupport=async(api,userId,admin,after)=>{
  after.parentElement.querySelector('.km-profile-support')?.remove();
  if(!admin||userId!==reonaId)return;
  const button=document.createElement('a');
  button.className='km-support-btn km-profile-support';
  button.textContent='💝 PayPayで応援する';
  button.target='_blank';
  button.rel='noopener noreferrer';
  after.after(button);
  try{
   const support=await readSupport(api);
   if(support&&ok(support.url)&&!support.expired)button.href=support.url;
  }catch(error){console.warn('応援リンクの取得に失敗しました',error)}
 };

 if(!panel)return;
 async function load(){
  if(typeof client==='undefined'||!client||!current)return;
  const support=await readSupport(client);
  if(!support)return;
  const {url,expired,daysLeft}=support;
  panel.classList.toggle('hide',!ok(url)||expired);
  if(ok(url)){link.href=url}
  if(input&&document.activeElement!==input&&!input.dataset.touched)input.value=url;
  if(state)state.textContent=!ok(url)?'⚪ 非表示':expired?'🔴 期限切れ（新しいリンクを貼ってください）':(daysLeft<=2?'🟠 あと'+daysLeft+'日で期限切れ':'🟢 表示中・あと'+daysLeft+'日');
 }
 save&&(save.onclick=async()=>{
  const v=input.value.trim();
  if(v&&!ok(v)){msg.textContent='PayPayのリンク（https://…paypay.ne.jp/…）を貼り付けてください';return}
  if(!v&&!confirm('応援の欄を非表示にしますか？'))return;
  save.disabled=true;
  const {error}=await client.rpc('kimetomo_admin_set_setting',{p_key:'support_paypay_url',p_value:v});
  save.disabled=false;
  msg.textContent=error?'保存できません: '+safeError(error):(v?'保存しました。プロフィールタブとれおなのプロフィールに応援ボタンが表示されます':'応援の欄を非表示にしました');
  if(error)return;
  if(input.value.trim()===v)delete input.dataset.touched;
  window.kmDC?.del('set-support_paypay_url');load();
 });
 input?.addEventListener('input',()=>{input.dataset.touched='1'});
 adminFold?.addEventListener('toggle',()=>{if(adminFold.open)load()});
 document.querySelectorAll('.km-bottom-nav [data-km-go="profile"],.km-bottom-nav [data-km-go="admin"]').forEach(x=>x.addEventListener('click',()=>setTimeout(load,300)));
 setTimeout(()=>{if(window.kmActiveTab==='profile')load();if(new URLSearchParams(location.search).get('support')==='1')window.kmOpenAdminItem?.('km-support-fold')},3000);
})();
