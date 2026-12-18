
/* 管理者メニュー：用途別のタブと、対応が必要な項目へのショートカット */
(function(){
 const admin=document.getElementById('admin');if(!admin)return;
 const h2=admin.querySelector(':scope > h2');if(!h2)return;
 const groups=[
  {key:'watch',label:'対応',ids:['km-report-fold','km-flag-fold','km-bugadm-fold','km-wroom-fold','km-ban-panel']},
  {key:'ops',label:'運営',ids:['km-admin-stats','km-pin-fold','km-mascot-fold','km-room-fold','km-support-fold']},
  {key:'invite',label:'招待',ids:['km-openinv-fold','km-waitlist-fold','km-wroominv-fold','km-invlog-fold']},
  {key:'settings',label:'設定',ids:['km-mfa-fold','km-admin-egress','km-admin-links']},
  {key:'ai',label:'AI',ids:['km-faq-review','km-faq-chat-questions','km-admin-ai-usage']}
 ];
 const KEY='km-admin-tab';
 // ここにない新しい項目は「設定」に入る
 const groupOf=el=>{for(const g of groups)if(g.ids.includes(el.id))return g.key;return 'settings'};
 const todo=document.createElement('div');todo.id='km-admin-todo';todo.className='km-admin-todo';
 const bar=document.createElement('div');bar.className='km-admin-tabs';bar.setAttribute('role','tablist');bar.setAttribute('aria-label','管理者メニューの種類');
 const buttons={};
 let current='watch';try{const s=localStorage.getItem(KEY);if(groups.some(g=>g.key===s))current=s}catch{}
 const items=()=>[...admin.children].filter(el=>el!==h2&&el!==todo&&el!==bar);
 function paint(){for(const el of items()){if(!el.dataset.kmAdminGroup)el.dataset.kmAdminGroup=groupOf(el);el.classList.toggle('km-admin-off',el.dataset.kmAdminGroup!==current)}}
 function select(key,remember){current=key;for(const g of groups){const on=g.key===key;buttons[g.key].classList.toggle('active',on);buttons[g.key].setAttribute('aria-selected',String(on))}paint();if(remember){try{localStorage.setItem(KEY,key)}catch{}}}
 // パソコンではキーボードの 1〜5 でもタブを切り替えられる（数字の印はパソコンだけ表示）。対応が必要な件数はタブの横に赤い数字で出す
 const counts={};
 groups.forEach((g,i)=>{const b=document.createElement('button');b.type='button';b.className='km-admin-tab';b.setAttribute('role','tab');b.title='キーボードの '+(i+1)+' でも切り替えられます';b.append(g.label);const n=document.createElement('span');n.className='km-admin-tab-count hide';counts[g.key]=n;const k=document.createElement('span');k.className='km-admin-key';k.setAttribute('aria-hidden','true');k.textContent=String(i+1);b.append(n,k);b.onclick=()=>select(g.key,true);buttons[g.key]=b;bar.append(b)});
 document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||admin.classList.contains('hide')||admin.offsetParent===null)return;
  const t=e.target;if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;
  const i=Number(e.key)-1;if(!(i>=0&&i<groups.length))return;
  e.preventDefault();select(groups[i].key,true);buttons[groups[i].key].focus();
 });
 h2.after(todo,bar);
 select(current,false);
 // あとから追加される項目にも、タブを当てはめる
 new MutationObserver(paint).observe(admin,{childList:true});

 // ほかの画面（ベルの通知など）から、管理者用の項目を開く
 window.kmOpenAdminItem=id=>{
  if(!window.kmIsAdmin)return;
  const el=document.getElementById(id);if(!el)return;
  document.querySelector('.km-bottom-nav [data-km-go="admin"]')?.click();
  select(el.dataset.kmAdminGroup||groupOf(el),true);
  setTimeout(()=>{if(el.tagName==='DETAILS'){if(el.open)el.dispatchEvent(new Event('toggle'));else el.open=true}el.scrollIntoView({behavior:'smooth',block:'start'})},300);
 };

 // 対応が必要なこと（0件のものは出さない）
 // 前回の結果をすぐ出す（読み込みを待たない）。新しい結果が来たら描き直す
 // 下（パソコンは左）の「管理」タブに、対応が必要な件数を赤い数字で出す（開かなくても分かる）
 const navBadge=(()=>{const btn=document.getElementById('km-nav-admin');if(!btn)return null;const b=document.createElement('span');b.className='km-nav-badge hide';btn.append(b);return b})();
 // failed：読み込めなかった項目の名前（あれば「ありません」とは出さない）
 function paintTodo(list,failed=[]){
  if(navBadge){const n=list.reduce((a,x)=>a+(x[1]||0),0);navBadge.textContent=n>99?'99+':String(n);navBadge.classList.toggle('hide',!n)}
  const per={};for(const [,n,to] of list){const el=document.getElementById(to);const k=el?(el.dataset.kmAdminGroup||groupOf(el)):'watch';per[k]=(per[k]||0)+(n||0)}
  for(const g of groups){const n=per[g.key]||0;counts[g.key].textContent=n>99?'99+':String(n);counts[g.key].classList.toggle('hide',!n)}
  todo.replaceChildren();
  todo.classList.toggle('km-admin-todo-empty',!list.length&&!failed.length);
  const title=document.createElement('p');title.className='km-admin-todo-title';title.textContent=list.length?'対応が必要なこと':failed.length?'対応状況を確認できませんでした':'対応が必要な項目はありません';todo.append(title);
  if(list.length){
   const row=document.createElement('div');row.className='km-admin-todo-row';
   for(const [label,n,to] of list){
    const b=document.createElement('button');b.type='button';b.className='km-admin-todo-item';
    const name=document.createElement('span');name.textContent=label;
    const count=document.createElement('strong');count.textContent=n+'件';
    b.append(name,count);b.onclick=()=>window.kmOpenAdminItem(to);row.append(b);
   }
   todo.append(row);
  }
  if(failed.length){const p=document.createElement('p');p.className='small';p.textContent='読み込めなかったもの：'+failed.join('・')+'（電波・2段階認証を確かめて、管理タブを開き直すと読み直します）';todo.append(p)}
 }
 const TODO_KEY='admin-todo-v2';
 const saved=window.kmDC?.get(TODO_KEY,864e5);if(Array.isArray(saved))paintTodo(saved);
 let loading=false,again=false,todoAt=0;
 async function loadTodo(){
  const c=window.client;if(!c||!window.kmIsAdmin)return;if(loading){again=true;return}loading=true;again=false;todoAt=Date.now();
  try{
   const [fl,bu,wq,wr,rp,faq,questions]=await Promise.all([c.rpc('kimetomo_admin_flagged'),c.rpc('kimetomo_admin_bug_reports'),c.rpc('kimetomo_admin_room_requests'),c.rpc('kimetomo_admin_room_reports'),c.rpc('kimetomo_admin_reports'),
     c.from('kimetomo_help_faq_reviews').select('id',{count:'exact',head:true}).eq('status','pending'),
     c.from('kimetomo_help_faq_suggestions').select('id',{count:'exact',head:true})
   ]);
   const day=Date.now()-864e5;
   // 一覧を開いて見た分は数えない（js/soft-filter.js が見た印を残す）
   let seen=0;try{seen=Number(localStorage.getItem('km-flag-seen')||0)}catch{}
   const list=[
    ['🚩 通報',(rp.data||[]).filter(x=>x.status==='new').length,'km-report-fold'],
    ['⚠️ 気になる投稿',(fl.data||[]).filter(x=>new Date(x.created_at).getTime()>day&&Number(x.id)>seen).length,'km-flag-fold'],
    ['🌷 女性だけの部屋',(wq.data||[]).filter(x=>x.status==='pending').length+(wr.data||[]).filter(x=>x.status==='open').length,'km-wroom-fold'],
    ['🐞 不具合報告',(bu.data||[]).filter(x=>x.status==='new'||x.status==='checking').length,'km-bugadm-fold'],
    ['FAQ改善候補',faq.count||0,'km-faq-review'],
    ['チャットからの質問',questions.count||0,'km-faq-chat-questions']
   ].filter(x=>x[1]>0);
   // 読み込みに失敗しても止まらず 0件 に見えてしまうので、失敗したものは名前を出す
   const failed=[[rp,'通報'],[fl,'気になる投稿'],[wq,'女性だけの部屋の申請'],[wr,'女性だけの部屋からの知らせ'],[bu,'不具合報告'],[faq,'FAQ改善候補'],[questions,'チャットから届いた質問']].filter(([r])=>r.error).map(([,name])=>name);
   if(failed.length)console.warn('admin todo: 読み込めなかったもの',failed,[rp,fl,wq,wr,bu].map(r=>r.error).filter(Boolean));
   paintTodo(list,failed);
   // 次に開いたとき（アプリを開き直したときも）すぐ出せるように端末に覚えておく（失敗があったときは覚えない）
   if(!failed.length)window.kmDC?.set(TODO_KEY,list);
   else todoAt=0; // すぐ読み直せるように
  }catch(e){todo.replaceChildren();const p=document.createElement('p');p.className='small';p.textContent='対応が必要なことを読み込めませんでした';todo.append(p)}
  finally{loading=false;if(again)loadTodo()}
 }
 window.kmLoadAdminTodo=loadTodo;
 window.kmRefreshAdmin=()=>{
  if(!window.kmIsAdmin)return;
  for(const item of admin.querySelectorAll(':scope > details[open]:not(.km-admin-off)'))item.dispatchEvent(new Event('toggle'));
  return loadTodo();
 };
 // ほかの端末で「気になる投稿」を見たら、こちらの件数も数え直す（js/live.js が端末の印を進めてから知らせる）
 window.addEventListener('km-seen-sync',e=>{if(e.detail?.includes('flag'))loadTodo()});
 // 管理タブを開いたとき：通報などはリアルタイムで数え直しているので、1分以内に読んだばかりなら読み直さない
 document.querySelector('.km-bottom-nav [data-km-go="admin"]')?.addEventListener('click',()=>{if(Date.now()-todoAt>60e3)loadTodo()});
 // 管理者メニューが表示されたら（ログイン直後など）一度読み込む
 new MutationObserver(()=>{if(!admin.classList.contains('hide'))loadTodo()}).observe(admin,{attributes:true,attributeFilter:['class']});
 if(!admin.classList.contains('hide'))loadTodo();
})();
