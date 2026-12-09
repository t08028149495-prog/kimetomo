/* 安心の設定（プロフィールの「🛡 安心の設定」）
   ・個人チャット（DM）を受け取る相手：誰からでも／自分から送った相手からだけ
   ・性別（♂・♀）を名前の横に表示しない
   変えたらすぐ保存する。止める仕組みは supabase/women_safety.sql */
(function(){
 const $=id=>document.getElementById(id);
 const pol=$('km-dm-policy'),hid=$('km-gender-hidden'),st=$('km-safety-state'),wb=$('km-women-badge'),wbRow=$('km-wbadge-row');
 if(!pol||!hid||!st)return;
 const say=t=>{st.textContent=t||''};
 const lock=on=>{pol.disabled=on;hid.disabled=on;if(wb)wb.disabled=on};
 window.kmSafetyLoad=async(options={})=>{
  if(!client||!current||(saving&&!options.afterFailure))return;
  const uid=current.id;
  // 安心の設定は端末に10分覚える（保存したら消す。js/device-cache.js）
  const f=()=>client.from('kimetomo_user_profiles').select('dm_policy,gender_hidden,women_badge').eq('user_id',uid).maybeSingle();
  let {data,error}=await (window.kmDC?window.kmDC.mine.get('safety',uid,600e3,f):f());
  if(error&&current?.id===uid&&/women_badge/.test(error.message||''))({data,error}=await client.from('kimetomo_user_profiles').select('dm_policy,gender_hidden').eq('user_id',uid).maybeSingle());
  if(current?.id!==uid||(saving&&!options.afterFailure))return;
  if(error){lock(true);say('この設定は、まだ使えません（準備中）');return}
  pol.value=data?.dm_policy||'all';hid.checked=!!data?.gender_hidden;lock(false);say('');
  // 🌷の印：女性だけの部屋のメンバー（♀）だけに出す
  if(wb&&wbRow){wb.checked=!!data?.women_badge;const s=window.kmWroomStatus?await window.kmWroomStatus():(await client.rpc('kimetomo_women_room_status')).data;if(current?.id===uid)wbRow.classList.toggle('hide',!(s?.member&&s?.female&&'women_badge' in (data||{})))}
 };
 let saving=false;
 async function save(row,done,uid=current?.id){
  if(!uid||current?.id!==uid||saving)return false;
  saving=true;
  lock(true);say('保存中…');window.kmDC?.mine.forget();
  try{
   await window.kmWriteOwnProfilePatch(uid,row);
   if(current?.id===uid){lock(false);say(done)}
   return true;
  }catch(e){if(current?.id===uid){await window.kmSafetyLoad({afterFailure:true});say('保存できませんでした：'+(e?.message||e))}return false}
  finally{saving=false;if(current?.id!==uid)void window.kmSafetyLoad().catch(()=>{})}
 }
 window.kmAiSafetyChange=async(uid,key,value)=>{
  if(!uid||current?.id!==uid)return false;
  if(key==='dm_policy'?!['all','known'].includes(value):!['gender_hidden','women_badge'].includes(key)||typeof value!=='boolean')return false;
  if(key==='women_badge'){
   const {data,error}=await client.rpc('kimetomo_women_room_status');
   if(error||!data?.member||!data?.female||current?.id!==uid)return false;
  }
  if(!await save({[key]:value},'保存しました。',uid))return false;
  if(current?.id===uid){
   if(key==='women_badge')window.kmWomenBadgeRefresh?.(uid);
   if(key==='gender_hidden')window.kmGenderSet?.(uid,value?'':($('my-profile-gender')?.value||''));
   void window.kmSafetyLoad().catch(()=>{});
  }
  return true;
 };
 pol.onchange=()=>save({dm_policy:pol.value},pol.value==='known'?'保存しました。知らない人からの個人チャットは届かなくなります':'保存しました。誰からでも受け取ります');
 if(wb)wb.onchange=async()=>{if(await save({women_badge:wb.checked},wb.checked?'保存しました。名前の横に🌷が出ます':'保存しました。🌷は出しません'))window.kmWomenBadgeRefresh?.(current.id)};
 hid.onchange=async()=>{
  if(!await save({gender_hidden:hid.checked},hid.checked?'保存しました。性別は表示されません':'保存しました。性別を表示します'))return;
  window.kmGenderSet?.(current.id,hid.checked?'':($('my-profile-gender')?.value||''));
  $('km-my-tags')?.replaceChildren(...(window.kmProfileTags?.({gender:$('my-profile-gender')?.value,gender_hidden:hid.checked,age_range:$('my-profile-age')?.value,prefecture:$('my-profile-pref')?.value})||[]));
 };
})();
