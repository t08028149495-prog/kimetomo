/* プッシュ通知が使えない端末では、投稿後にメール通知を案内する。
   プッシュ通知の案内は push.js で表示する。 */
(function(){
 const KEY='km-notify-nudge-until';
 const later=days=>{try{localStorage.setItem(KEY,String(Date.now()+days*864e5))}catch{}};
 const pushSupported=()=>'Notification' in window&&'serviceWorker' in navigator&&'PushManager' in window;
 const pushOn=()=>document.getElementById('kimetomo-push-button')?.dataset.on==='1';
 async function emailOn(){
  try{
   const f=()=>client.rpc('kimetomo_my_email');
   const {data,error}=await (window.kmDC?window.kmDC.mine.get('email',current.id,1800e3,f):f());
   if(error)return true; // 分からないときはすすめない
   const r=Array.isArray(data)?data[0]:data;return !!r?.email;
  }catch{return true}
 }
 function openEmail(){
  document.querySelector('.km-bottom-nav [data-km-go="profile"]')?.click();
  setTimeout(()=>{const box=document.getElementById('km-email-box');if(!box)return;box.open=true;box.scrollIntoView({behavior:'smooth',block:'start'});setTimeout(()=>document.getElementById('km-email-input')?.focus({preventScroll:true}),400)},500);
 }
 window.kmNotifyNudge=async function(){
  try{
   if(typeof client==='undefined'||!client||!current)return;
   try{if(Date.now()<Number(localStorage.getItem(KEY)||0))return}catch{}
   if(document.getElementById('km-notify-nudge'))return;
   if(pushOn())return;
   if(pushSupported()&&Notification.permission!=='denied')return;
   if(await emailOn()||document.getElementById('km-notify-nudge')||document.getElementById('km-push-nudge'))return;
   const feed=document.getElementById('timeline-feed');if(!feed)return;
   later(3);
   const box=document.createElement('div');box.id='km-notify-nudge';box.className='km-install km-notify-nudge';box.setAttribute('role','status');
   const text=document.createElement('span');
   text.textContent='📧 投稿しました！ リアクションやコメントがついたら、メールで知らせましょうか？';
   const btns=document.createElement('div');btns.className='km-install-btns';
   const yes=document.createElement('button');yes.type='button';yes.textContent='メールを登録する';
   const no=document.createElement('button');no.type='button';no.className='ghost';no.textContent='あとで';
   no.onclick=()=>{later(14);box.remove()};
   yes.onclick=()=>{box.remove();openEmail()};
   btns.append(yes,no);box.append(text,btns);
   feed.before(box);
  }catch(e){console.warn('通知のおすすめ',e)}
 };
})();
