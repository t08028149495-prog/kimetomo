
/* いつでも入力できる投稿欄（入力欄と「投稿」ボタンを常に表示し、お題・おみくじ・アンケートは入力を始めたら出す） */
(function(){
 const ta=document.getElementById('timeline-body'),submit=document.getElementById('timeline-submit'),extras=document.getElementById('km-compose');
 if(!ta||!submit||!extras)return;
 const row=document.createElement('div');row.className='km-quick';
 extras.before(row);row.append(ta,submit);
 // ✨ 今日のお題は、いつも見えるように入力欄のすぐ上に出す（読む→タップ→書く）。おみくじの結果もその下に出す
 const topic=document.getElementById('km-topic'),omi=document.getElementById('km-omikuji-result');
 if(topic){topic.classList.add('km-topic-card');row.before(topic);if(omi)row.before(omi)}
 submit.textContent='投稿';
 const grow=()=>{ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight,220)+'px'};
 const hasAttachment=()=>[...extras.querySelectorAll('input[type=file]')].some(input=>input.files.length);
 const openExtras=()=>extras.classList.remove('hide');
 ta.addEventListener('input',grow);
 // パソコン：Ctrl + Enter（Macは ⌘ + Enter）で投稿。コメント・投稿の編集欄でも送信・保存する
 submit.title='Ctrl + Enter でも投稿できます';
 document.addEventListener('keydown',e=>{
  if(e.key!=='Enter'||!(e.ctrlKey||e.metaKey)||e.isComposing)return;
  if(e.target===ta){e.preventDefault();if(!submit.disabled)submit.click();return}
  const form=e.target.closest?.('.km-comment-form');
  if(form&&e.target.tagName==='TEXTAREA'){const btns=[...form.querySelectorAll('button')];const last=btns[btns.length-1];if(last&&!last.disabled){e.preventDefault();last.click()}}
 });
 const aiDraft=document.createElement('button');aiDraft.type='button';aiDraft.className='ghost km-ai-draft-link';
 aiDraft.textContent='AIで投稿文を考える';aiDraft.dataset.kmTimelineAiDraft='';
 aiDraft.addEventListener('click',()=>window.kmStartAiDraft?.({
   kind:'timeline', input:ta,
   valid:()=>document.body.classList.contains('km-nav-ready')&&window.kmActiveTab==='ai'&&!submit.disabled,
   open:()=>window.kmOpenAiFromTimeline?.(),
   close:()=>window.kmReturnToTimeline?.(),
 }));
 const saved=document.createElement('button');saved.type='button';saved.className='ghost';
 saved.textContent='保存した投稿';
 saved.addEventListener('click',()=>window.kmShowSavedPosts?.());
 const actions=document.createElement('div');actions.className='km-quick-actions';
 actions.append(aiDraft,saved);row.after(actions);
 ta.addEventListener('focus',openExtras);
 window.kmCloseCompose=()=>{extras.classList.add('hide');extras.querySelector('.km-opts')?.classList.remove('km-more-open');document.getElementById('km-opt-more')?.setAttribute('aria-expanded','false');ta.style.height='';ta.blur()};
 // 入力欄の外をタップして、何も書いていなければたたむ
 document.addEventListener('click',e=>{if(!extras.classList.contains('hide')&&!ta.value.trim()&&!hasAttachment()&&!e.target.closest('#timeline .km-quick,#km-compose,#km-topic,#km-omikuji-result'))window.kmCloseCompose()});
 // 入力欄をタップしたあと何も書かずにキーボードを閉じ、タイムラインをスクロールしたらたたむ（オプションを選んだ・画像やアンケートを付けたときはそのまま）
 const untouched=()=>!ta.value.trim()&&!hasAttachment()&&!extras.querySelector('input[type=checkbox]:checked')&&document.getElementById('km-poll-compose')?.classList.contains('hide')!==false;
 window.addEventListener('scroll',()=>{if(!extras.classList.contains('hide')&&document.activeElement!==ta&&untouched())window.kmCloseCompose()},{passive:true});
 // お題を使ったときは入力欄の高さも合わせる
 document.getElementById('km-topic-use')?.addEventListener('click',()=>{openExtras();setTimeout(grow,0)});
})();
