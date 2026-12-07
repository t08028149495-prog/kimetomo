
/* URL をリンクにする（テキストは安全に textContent で入れる） */
function kmLinkify(el,text){
 el.replaceChildren();
 const re=/https?:\/\/[^\s<>"'（）「」、。]+/g;let last=0,m;
 while((m=re.exec(text))){
  let url=m[0].replace(/[).,!?！？]+$/,'');
  if(m.index>last)el.append(text.slice(last,m.index));
  const a=document.createElement('a');a.href=url;a.textContent=url.length>60?url.slice(0,57)+'…':url;a.target='_blank';a.rel='noopener noreferrer';a.className='km-link';
  el.append(a);last=m.index+url.length;re.lastIndex=last;
 }
 if(last<text.length)el.append(text.slice(last));
}
const KM_LINK_PREVIEW_CACHE='link-previews',KM_LINK_PREVIEW_TTL=86400000,KM_LINK_PREVIEW_LIMIT=200;
let kmLinkPreviewsMigrated=false;
function kmLinkPreviewText(data){
 if(!data?.title)return false;
 return {url:data.url,title:data.title,site:data.site,description:data.description};
}
function kmLinkPreviewCache(){
 const saved=window.kmDC?.get(KM_LINK_PREVIEW_CACHE,KM_LINK_PREVIEW_TTL);
 const recent=Array.isArray(saved)?saved:[];
 if(!kmLinkPreviewsMigrated){
  kmLinkPreviewsMigrated=true;
  const legacy='km-lp:',entries=new Map(recent.map(row=>[row.url,row]));
  try{
   for(let i=localStorage.length-1;i>=0;i--){
    const key=localStorage.key(i);
    if(!key?.startsWith(legacy))continue;
    const url=key.slice(legacy.length);
    try{
     const row=JSON.parse(localStorage.getItem(key));
     if(row&&Date.now()-row.at<KM_LINK_PREVIEW_TTL&&(!entries.has(url)||entries.get(url).at<row.at)){
      entries.set(url,{url,at:row.at,data:kmLinkPreviewText(row.data)});
     }
    }catch{}
    localStorage.removeItem(key);
   }
  }catch{}
  const kept=[...entries.values()].sort((a,b)=>a.at-b.at).slice(-KM_LINK_PREVIEW_LIMIT);
  if(kept.length)window.kmDC?.set(KM_LINK_PREVIEW_CACHE,kept);
  return kept;
 }
 return recent;
}
/* 投稿の最初の URL を文字のカードで表示（端末には1日、最大200件を保存） */
async function kmAttachLinkPreview(bodyEl,text){
 const m=(text||'').match(/https?:\/\/[^\s<>"'（）「」、。]+/);if(!m)return;
 const url=m[0].replace(/[).,!?！？]+$/,'');
 await new Promise(r=>setTimeout(r,0));
 const cached=kmLinkPreviewCache().find(row=>row.url===url&&Date.now()-row.at<KM_LINK_PREVIEW_TTL);
 let data=cached?.data;
 if(!cached){
  try{const {data:d,error}=await client.functions.invoke('link-preview',{body:{url}});data=error?false:kmLinkPreviewText(d)}catch{data=false}
  const at=Date.now();
  const rows=kmLinkPreviewCache().filter(row=>row.url!==url&&at-row.at<KM_LINK_PREVIEW_TTL);
  rows.push({url,at,data});
  window.kmDC?.set(KM_LINK_PREVIEW_CACHE,rows.slice(-KM_LINK_PREVIEW_LIMIT));
 }
 if(!data||!data.title||!bodyEl.parentElement)return;
 const card=document.createElement('a');card.className='km-lp';card.href=/^https?:\/\//i.test(data.url||'')?data.url:url;card.target='_blank';card.rel='noopener noreferrer';
 const box=document.createElement('div');box.className='km-lp-text';
 const site=document.createElement('span');site.className='km-lp-site';site.textContent=data.site||'';
 const t=document.createElement('strong');t.textContent=data.title;
 box.append(site,t);
 if(data.description){const d=document.createElement('span');d.className='km-lp-desc';d.textContent=data.description;box.append(d)}
 card.append(box);
 const after=bodyEl.nextElementSibling?.classList.contains('km-readmore')?bodyEl.nextElementSibling:bodyEl;
 after.after(card);
}
