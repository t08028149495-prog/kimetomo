
/* アプリ化（ホーム画面から開いた）ときだけ「下に引っぱって更新」 */
(function(){
 const standalone=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 if(!(standalone&&window.matchMedia('(pointer: coarse)').matches)&&!/[?&]km-ptr=1/.test(location.search))return;
 document.documentElement.classList.add('km-ptr-active');
 const ind=document.createElement('div');ind.className='km-ptr';ind.innerHTML='<span class="km-ptr-icon">↓</span><span class="km-ptr-text">引っぱって更新</span>';
 document.body.append(ind);
 const icon=ind.querySelector('.km-ptr-icon'),text=ind.querySelector('.km-ptr-text');
 const TH=80;let startY=null,startX=0,dist=0,refreshing=false,resetTimer;
 // 中身を別にスクロールできる場所（チャット欄など）や入力欄では反応させない
 const inScroller=el=>{for(let e=el;e&&e!==document.body;e=e.parentElement){if(e.matches?.('input,textarea,select,#chat-feed,.km-profile-overlay,.km-report-overlay,.km-avatar-zoom,.km-more-menu'))return true;const cs=getComputedStyle(e);if(/(auto|scroll)/.test(cs.overflowY)&&e.scrollHeight>e.clientHeight&&e.scrollTop>0)return true}return false};
 function paint(){const d=Math.min(dist,TH*1.4);ind.style.transform='translate(-50%,'+(d-50)+'px)';ind.style.opacity=String(Math.min(1,d/TH));const ready=dist>=TH;icon.style.transform=ready?'rotate(180deg)':'none';text.textContent=ready?'離すと更新':'引っぱって更新'}
 function reset(){startY=null;dist=0;ind.style.transition='transform .2s,opacity .2s';ind.style.transform='translate(-50%,-50px)';ind.style.opacity='0';setTimeout(()=>{ind.style.transition=''},200)}
 window.addEventListener('touchstart',e=>{
  if(refreshing)return;
  if(e.touches.length!==1){if(startY!==null)reset();return}
  if(window.scrollY>0||inScroller(e.target))return;
  clearTimeout(resetTimer);
  startX=e.touches[0].clientX;
  startY=e.touches[0].clientY;
  dist=0;
 },{passive:true});
 window.addEventListener('touchmove',e=>{
  if(startY===null)return;
  if(e.touches.length!==1){reset();return}
  const dy=e.touches[0].clientY-startY;
  const dx=e.touches[0].clientX-startX;
  if(dy<=0||Math.abs(dx)>dy||window.scrollY>0){reset();return}
  dist=dy*0.55;
  paint();
 },{passive:true});
 window.addEventListener('touchcancel',()=>{if(startY!==null)reset()},{passive:true});
 window.addEventListener('touchend',async()=>{
  if(startY===null)return;
  const go=dist>=TH;
  reset();
  if(!go)return;
  const refreshData=async()=>{
   if(window.kmActiveTab==='timeline'){
    if(window.kmConfirmTimelineRefresh?.()===false)return false;
    try{window.kmTopicNext?.()}catch{}
   }
   await window.kmRefreshData?.();
  };
  refreshing=true;
  text.textContent='更新中…';ind.style.opacity='1';ind.style.transform='translate(-50%,20px)';
  try{
   const result=await (window.kmRefreshPage?.(refreshData)??refreshData());
   if(result==='reloading')return;
   if(result==='cancelled'){reset();return}
   text.textContent=result==='version-check-failed'?'最新版を確認できませんでした':'更新しました';
  }catch{
   text.textContent='更新できませんでした';
  }finally{
   refreshing=false;
  }
  resetTimer=setTimeout(reset,900);
 },{passive:true});
 reset();
})();
