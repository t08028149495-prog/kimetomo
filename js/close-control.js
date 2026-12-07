/* 開いた画面を、端末の「戻る」や Escape で閉じる。 */
(()=>{
 const fallback=[];
 document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.isComposing||event.key!=='Escape'||!fallback.length)return;
  event.preventDefault();
  fallback.at(-1)();
 });
 window.kmCloseControl=onClose=>{
  let watcher=null,active=true;
  function close(){
   if(!active)return;
   active=false;
   if(watcher)watcher.destroy();
   else fallback.splice(fallback.indexOf(close),1);
   onClose();
  }
  if(typeof window.CloseWatcher==='function'){
   watcher=new window.CloseWatcher();
   watcher.addEventListener('close',close);
  }else fallback.push(close);
  return close;
 };
})();
