/* 🌷 女性のための安心ガイド（プロフィールタブ）
   ・保存した性別が♀か、性別を選んでいない人に出す（♂の人には出さない。性別を隠していても出る）。
   ・共通の安心機能は「🛡 安心の設定」にまとめ、ここでは女性向けの機能を案内する。
   ・女性だけの部屋：入れる条件を満たした人（申請の条件 か AIで確認する条件）には「部屋に入る」ボタンを出して、いちばん上に置く。
     メンバーには「部屋を開く」。状態は kimetomo_women_room_status（1分覚える）と kimetomo_wroom_ai_status（申請の条件がまだの人だけ聞く） */
(function(){
 const $=id=>document.getElementById(id);
 const box=$('km-women-guide');if(!box)return;
 let female=false,gender='',wr=null,wrAt=0;
 const mk=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
 // 各項目は折りたたみ式：見出し（アイコン・名前・オン/オフ）だけ出して、押すと説明とボタンが開く。
 // 描き直しても開いた・閉じた状態は覚えておく（openState、見出しの名前ごと）。defOpen は最初から開いておくもの
 const openState=new Map();
 function item(icon,title,text,state,go,defOpen){
  const li=mk('li','km-wg-item');
  const d=mk('details','km-wg-det');d.open=openState.has(title)?openState.get(title):!!defOpen;
  d.addEventListener('toggle',()=>openState.set(title,d.open));
  const sum=mk('summary','km-wg-sum');
  sum.append(mk('span','km-wg-icon',icon),mk('strong','km-wg-name',title));
  if(state)sum.append(mk('span','km-wg-state'+(state.on?' on':''),state.text));
  const chev=mk('span','km-wg-chev','›');chev.setAttribute('aria-hidden','true');sum.append(chev);
  const body=mk('div','km-wg-body');body.append(mk('p','small',text));
  if(go){const b=mk('button',(go.main?'':'ghost ')+'km-wg-go'+(go.main?' km-wg-main':''),go.label);b.type='button';b.onclick=go.fn;body.append(b)}
  d.append(sum,body);li.append(d);return li;
 }
 // 女性だけの部屋の状態：member（参加中）・pending（申請中）・open（入れる）・null（まだ入れない／♀でない）
 async function loadRoom(){
  if(gender!=='female'||typeof client==='undefined'||!client||typeof current==='undefined'||!current){wr=null;return}
  if(Date.now()-wrAt<60000)return;wrAt=Date.now();
  try{
   const s=window.kmWroomStatus?await window.kmWroomStatus():(await client.rpc('kimetomo_women_room_status')).data;
   if(!s||!s.female){wr=null}
   else if(s.member)wr={kind:'member',room:String(s.room_id||'')};
   else if(s.request==='pending')wr={kind:'pending'};
   else if(s.request==='rejected')wr=null;
   else if(s.days_left===0&&s.acts>=s.acts_need&&s.gender_days_left===0)wr={kind:'open'};
   else{const {data:a}=await client.rpc('kimetomo_wroom_ai_status');const ng=['ever_male','not_female','rejected','member','login','no_room','used_up','days','acts','gender_days','today','errors'];wr=a&&a.state&&!ng.includes(a.state)?{kind:'open'}:null}
  }catch{wr=null}
 }
 // グループタブへ移る（メンバーなら、その部屋を選んでから）
 function goRoom(){
  if(wr?.kind==='member'&&wr.room){
   window.kmChatTargetRoom=wr.room;
   const sel=$('chat-room');if(sel&&[...sel.options].some(o=>o.value===wr.room)&&sel.value!==wr.room){sel.value=wr.room;sel.dispatchEvent(new Event('change'))}
  }
  document.querySelector('.km-bottom-nav [data-km-go="chat"]')?.click();
 }
 function roomItem(){
  const k=wr?.kind;
  const text=k==='member'?'確認された女性だけのグループチャットに参加しています。女性同士で気軽におしゃべりしてね。'
   :k==='pending'?'参加の申請を受け付けました。管理者の確認をお待ちください。結果はベルでお知らせします。'
   :k==='open'?'あなたは参加できる条件を満たしています！確認された女性だけのグループチャットで、女性同士で安心しておしゃべりできます。下のボタンから申請するか、AIでその場の写真を確認してすぐ入れます（写真はキメ友に保存されません）。'
   :'確認された女性だけが入れるグループチャットです。「グループ」タブから申請できます（AIでその場の写真を確認してすぐ入る方法もあります）。写真はキメ友に保存されません。';
  const state=k==='member'?{on:true,text:'参加中'}:k==='pending'?{on:false,text:'申請中'}:k==='open'?{on:true,text:'入れます'}:null;
  const go=k==='member'?{label:'🌷 部屋を開く',fn:goRoom,main:true}:k==='pending'?{label:'申請の様子を見る',fn:goRoom}:k==='open'?{label:'🌷 女性だけの部屋に入る',fn:goRoom,main:true}:null;
  // 入れる人・参加中の人は、ボタンが見えるように最初から開いておく
  const pick=k==='open'||k==='member';
  const li=item('🌷','女性だけの部屋',text,state,go,pick);if(pick)li.classList.add('km-wg-pick');return li;
 }
 function paint(){
  box.classList.toggle('hide',!female);if(!female)return;
  const list=mk('ul','km-wg-list');
  list.append(
   roomItem(),
   item('🔒','女性だけに見せる投稿・匿名の相談','部屋のメンバーになると、投稿欄に「🌷 女性だけ」「🙈 匿名で相談」が出ます。男性には見えず、匿名の相談は誰が書いたか管理者にしか分かりません。',null,null),
   item('🔕','コメントなし・24時間で消える投稿','投稿欄の「🔕 コメントなし」「⏳ 24時間で消す」で、知らない人からのコメントを受け付けない・あとに残さない投稿ができます。',null,null)
  );
  const guide=mk('details','km-email-box');
  guide.open=box.querySelector(':scope > details')?.open??false;
  guide.append(mk('summary','km-wg-title','🌷 女性に便利な機能紹介'),mk('p','small km-wg-lead','DMの受け取り方、性別の表示、ブロック・ミュートは「安心の設定」で確認できます。困ったときは通報や管理者への連絡をしてください。'),list);
  box.replaceChildren(guide);
 }
 // loadMyProfile（js/app.js）から、保存されている性別を渡してもらう
 window.kmWomenGuide=g=>{female=g!=='male';if(g!==gender){gender=g||'';wrAt=0}paint();loadRoom().then(()=>{if(female)paint()})};
 // プロフィールタブを開くたびに、部屋の状態を見直す（1分に1回まで）
 document.querySelectorAll('.km-bottom-nav [data-km-go="profile"]').forEach(x=>x.addEventListener('click',()=>{if(female)loadRoom().then(()=>{if(female)paint()})}));
})();
