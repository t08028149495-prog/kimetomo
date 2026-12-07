
/* アンケートの表示と投票 */
function kmRenderPoll(post,options,votes){
 if(!options||!options.length)return null;
 const box=document.createElement('div');box.className='km-poll';
 let saving=false;
 const total=votes.length,mine=votes.find(v=>v.user_id===current?.id);
 options.forEach((text,i)=>{
  const count=votes.filter(v=>v.option_index===i).length,pct=total?Math.round(count*100/total):0;
  const b=document.createElement('button');b.type='button';b.className='km-poll-option'+(mine&&mine.option_index===i?' mine':'');
  const bar=document.createElement('span');bar.className='km-poll-bar';bar.style.width=pct+'%';
  const label=document.createElement('span');label.className='km-poll-label';label.textContent=(mine&&mine.option_index===i?'✓ ':'')+text;
  const num=document.createElement('span');num.className='km-poll-count';num.textContent=total?pct+'%（'+count+'）':'';
  b.append(bar,label,num);
  b.onclick=async()=>{
   if(saving||!current)return;
   saving=true;b.disabled=true;
   const uid=current.id,remove=mine?.option_index===i;
   try{
    const r=remove
      ?await client.from('kimetomo_timeline_poll_votes').delete().eq('post_id',post.id).eq('user_id',uid)
      :await client.from('kimetomo_timeline_poll_votes').upsert({post_id:post.id,user_id:uid,option_index:i},{onConflict:'post_id,user_id'});
    if(r.error)throw r.error;
   }catch(error){window.kmTimelineActionError?.('投票できません: '+safeError(error));saving=false;b.disabled=false;return}
   // 票の再取得に失敗した場合も、保存済みの変更を反映し、タイムラインの下書きは残す。
   const local=votes.filter(v=>v.user_id!==uid);
   if(!remove)local.push({post_id:post.id,user_id:uid,option_index:i});
   let updated=local;
   try{
    const r=await window.kmReadTimelineRows('kimetomo_timeline_poll_votes','post_id,user_id,option_index',[post.id],['user_id']);
    if(!r.error)updated=r.data||local;
   }catch{}
   if(current?.id===uid){const nb=kmRenderPoll(post,options,updated);if(nb)box.replaceWith(nb)}
  };
  box.append(b);
 });
 const foot=document.createElement('div');foot.className='small';foot.textContent='📊 '+total+'票'+(mine?'・もう一度押すと取り消し／別の選択肢で変更できます':'・タップして投票');
 box.append(foot);
 return box;
}

/* タイムラインの新着バッジ（自分以外の新しい投稿の数） */
(function(){
 const key=()=>current?'km-tl-seen-'+current.id:null;
 const getSeen=()=>{try{return localStorage.getItem(key())}catch{return null}};
 const setSeen=v=>{try{localStorage.setItem(key(),v)}catch{}};
 const btn=document.querySelector('.km-bottom-nav [data-km-go="timeline"]');
 if(!btn)return;
 const badge=document.createElement('span');badge.className='km-nav-badge hide';btn.append(badge);
 function show(n){badge.textContent=n>99?'99+':String(n);badge.classList.toggle('hide',!n)}
 // タイムラインを開いたら、読み込んだ投稿はすべて「見た」にする（2026-11-26：画面に映った投稿だけを覚える「未読」のしくみは廃止）
 let lastPosts=[];
 window.kmTimelineMarkSeen=function(posts){
  if(posts?.length)lastPosts=posts;
  if(!current||window.kmActiveTab!=='timeline'||document.hidden)return;
  const prev=getSeen()||'';
  const newest=lastPosts.reduce((x,p)=>p.created_at>x?p.created_at:x,'')||new Date().toISOString();
  const now=newest>prev?newest:prev;setSeen(now);
  // ほかの端末（PC とスマホなど）にも「ここまで見た」を伝える（js/live.js。進んだときだけ）
  if(now!==prev)window.kmSeenPush?.('tl',now);
  base=0;extra.clear();baseAt=Date.now();baseUid=current.id;show(0);
 };
 // 新着の数は端末で数える：一度 Supabase で数えたら、あとはリアルタイムで届いた投稿（js/live.js）を足すだけ。
 // リアルタイムが切れていた間（裏に回したときなど）は、もう一度 Supabase で数え直す
 let base=0,baseAt=0,baseUid=null;const extra=new Set();
 const total=()=>base+extra.size;
 window.addEventListener('km-live-post',e=>{
  const r=e.detail;if(!r||!current||!baseAt||baseUid!==current.id)return;
  const seen=getSeen();if(seen&&r.created_at<=seen)return;
  extra.add(String(r.id));if(!(window.kmActiveTab==='timeline'&&!document.hidden))show(total());
 });
 // force：リアルタイムを信用せず必ず数え直す（画面に戻ったとき。iPhone は裏に回すと通信が止まり、
 // つながったままに見えても、その間の投稿が届いていないことがあるため）
 async function check(force){
  if(typeof client==='undefined'||!client||!current||!document.body.classList.contains('km-nav-ready'))return;
  let seen=getSeen();
  if(!seen){seen=new Date().toISOString();setSeen(seen)}
  if(window.kmActiveTab==='timeline'&&!document.hidden){show(0);return}
  if(force!==true&&window.kmLiveOk&&baseAt&&baseUid===current.id&&baseAt>=(window.kmLiveSince||Infinity)){show(total());return}
  const t=Date.now(),uid=current.id;
  const {count,error}=await client.from('kimetomo_timeline_posts').select('id',{count:'exact',head:true}).gt('created_at',seen).neq('author_id',current.id);
  if(!error&&current?.id===uid){base=count||0;extra.clear();baseAt=t;baseUid=uid;show(total())}
 }
 // タイムラインのタブを押したとき：新着がある・3分以上たった・まだ空のときだけ読み直す（それ以外は今の画面のまま）
 btn.addEventListener('click',()=>{const n=total();show(0);setTimeout(()=>{
  const feed=document.getElementById('timeline-feed'),stale=!window.kmTimelineLoadedAt||Date.now()-window.kmTimelineLoadedAt>180000;
  // 書きかけのコメントがあるときは、自動では読み直さない（読み直すと消えてしまう）
  if(feed?.childElementCount&&[...feed.querySelectorAll('textarea,input[type=text]')].some(x=>x.value.trim())){window.kmTimelineMarkSeen?.([]);if(n&&!document.getElementById('km-live-new'))show(n);return}
  if(n||stale||!feed?.childElementCount||document.getElementById('km-live-new'))window.loadTimeline?.();else window.kmTimelineMarkSeen?.([]);
 },0)});
 document.querySelectorAll('.km-bottom-nav [data-km-go]').forEach(b=>b.addEventListener('click',()=>setTimeout(check,300)));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)check(true)});
 setInterval(()=>{if(!document.hidden)check()},60000);
 setTimeout(check,3000);
 // iPhone は起動が遅く、3 秒後にはまだログイン中のことがある。下のタブが出たらすぐ数える
 window.addEventListener('km-nav-ready',()=>check(true));
 // iPhone で前の画面に戻ったとき（画面がそのまま戻る）も数え直す
 window.addEventListener('pageshow',e=>{if(e.persisted)check(true)});
 // ほかの端末でタイムラインを見たら、こちらの赤い数字も数え直す（js/live.js が端末の印を進めてから知らせる）
 window.addEventListener('km-seen-sync',e=>{if(e.detail?.includes('tl'))check(true)});
})();
