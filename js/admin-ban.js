
/* 管理者だけが使える BAN（利用停止） */
(function(){
 const list=document.getElementById('km-ban-list'),load=document.getElementById('km-ban-load');
 if(!list||!load)return;
 // 管理タブを開くたびに全員（600人以上）を読み込むと重いので、「メンバー管理（BAN）」を開いたときだけ読む
 // 表示は名前・ログインIDで探せるようにし、一度に出すのは BAN 中の人＋50人まで
 const panel=document.getElementById('km-ban-panel');
 const search=document.createElement('input');search.type='search';search.id='km-ban-search';search.placeholder='名前・ログインIDで探す';search.setAttribute('aria-label','メンバーを名前・ログインIDで探す');search.style.cssText='width:100%;margin-top:10px';
 load.after(search);
 let members=[],shown=50,loadedAt=0,loadedUid=null,loadingUid=null,revision=0;
 const needsLoad=()=>loadedUid!==current?.id||!loadedAt||Date.now()-loadedAt>300e3;
 function showMembers(){
  const bc=document.getElementById('km-ban-count');if(bc){const banned=members.filter(m=>m.banned).length;bc.textContent=members.length+'人'+(banned?'・BAN中 '+banned+'人':'')}
  paint();
 }
 function setBan(uid,userId,banned,reason=''){
  if(loadedUid!==uid||current?.id!==uid)return;
  revision++;
  const member=members.find(m=>m.user_id===userId);
  if(member){member.banned=banned;member.reason=reason.trim()||null}
  showMembers();
 }
 async function kmLoadBanMembers(){
  const uid=current?.id;
  if(!uid||loadingUid===uid||typeof client==='undefined'||!client)return;
  if(loadedUid!==uid){members=[];loadedAt=0;loadedUid=uid;shown=50}
  loadingUid=uid;const started=revision;
  if(!members.length)list.textContent='読み込み中…';
  // Supabase は1回に1000行までしか返さないので、1000人ずつ分けて全員ぶん読む
  try{
   const data=[],got=new Set();
   for(let from=0;;from+=1000){
    const r=await client.rpc('kimetomo_admin_members').range(from,from+999);
    if(started!==revision||current?.id!==uid||loadedUid!==uid)return;
    if(r.error)throw r.error;
    for(const m of r.data||[])if(!got.has(m.user_id)){got.add(m.user_id);data.push(m)}
    if((r.data||[]).length<1000)break;
   }
   members=data;loadedAt=Date.now();showMembers();
  }catch(error){if(started===revision&&current?.id===uid&&loadedUid===uid)list.textContent='メンバー一覧を取得できません: '+safeError(error)}
  finally{if(loadingUid===uid)loadingUid=null}
 }
 function paint(){
  list.replaceChildren();
  if(!members.length){list.textContent='メンバーがいません。';return}
  const q=search.value.trim().toLowerCase();
  const hit=q?members.filter(m=>(m.display_name||'').toLowerCase().includes(q)||(m.login_id||'').toLowerCase().includes(q)):members;
  // BAN 中の人はいつも上に出す
  const sorted=[...hit].sort((a,b)=>Number(b.banned)-Number(a.banned)||(a.display_name||'').localeCompare(b.display_name||'','ja'));
  const view=sorted.slice(0,Math.max(shown,sorted.filter(m=>m.banned).length));
  if(!view.length){list.textContent='見つかりません。';return}
  for(const m of view){
   const card=document.createElement('div');card.className='person';
   const name=document.createElement('div');name.className='name';name.textContent=(m.display_name||'名前なし')+(m.is_admin?'（管理者）':'')+(m.banned?'　🚫 BAN中':'');
   card.append(name);
   if(m.login_id){const li=document.createElement('div');li.className='small';li.textContent='ログインID：'+m.login_id;card.append(li)}
   if(m.banned&&m.reason){const r=document.createElement('div');r.className='small';r.textContent='理由: '+m.reason;card.append(r)}
   if(!m.is_admin){
    const uid=loadedUid;
    const b=document.createElement('button');b.type='button';
    if(m.banned){
     b.className='ghost';b.textContent='BANを解除する';
     b.onclick=async()=>{if(current?.id!==uid)return;if(!confirm((m.display_name||'このメンバー')+'さんのBANを解除しますか？'))return;b.disabled=true;const {error:e}=await client.rpc('kimetomo_admin_unban',{p_user:m.user_id});if(e){alert('解除できませんでした: '+safeError(e));b.disabled=false;return}setBan(uid,m.user_id,false)};
    }else{
     b.className='danger';b.textContent='BANする';
     b.onclick=async()=>{if(current?.id!==uid)return;const reason=prompt((m.display_name||'このメンバー')+'さんをBANします。\n理由を入力してください（空でもOK）','');if(reason===null)return;if(!confirm('本当にBANしますか？'))return;b.disabled=true;const {error:e}=await client.rpc('kimetomo_admin_ban',{p_user:m.user_id,p_reason:reason});if(e){alert('BANできませんでした: '+safeError(e));b.disabled=false;return}setBan(uid,m.user_id,true,reason)};
    }
    b.style.marginTop='8px';card.append(b);
   }
   list.append(card);
  }
  if(sorted.length>view.length){const more=document.createElement('button');more.type='button';more.className='ghost full';more.style.marginTop='10px';more.textContent='もっと見る（残り '+(sorted.length-view.length)+'人）';more.onclick=()=>{shown+=50;paint()};list.append(more)}
 }
 let typing=null;
 search.addEventListener('input',()=>{clearTimeout(typing);typing=setTimeout(()=>{shown=50;paint()},200)});
 load.addEventListener('click',kmLoadBanMembers);
 // 開いたとき：初めて、または 5 分以上たっていたら読み直す
 panel?.addEventListener('toggle',()=>{if(panel.open&&needsLoad())kmLoadBanMembers()});
 // 管理タブを開いたときは、この欄を開いているときだけ読み直す
 document.querySelectorAll('.km-bottom-nav [data-km-go="admin"]').forEach(x=>x.addEventListener('click',()=>{if(panel?.open&&needsLoad()&&!document.getElementById('admin').classList.contains('hide'))kmLoadBanMembers()}));
 window.kmLoadBanMembers=kmLoadBanMembers;
})();
