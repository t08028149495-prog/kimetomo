/* みんなのお題と投稿時の気持ち */
(function(){
  const topic=document.getElementById('km-topic');
  const compose=document.getElementById('km-compose');
  if(!topic||!compose)return;
  const make=(tag,className='',text='')=>{
    const node=document.createElement(tag);
    if(className)node.className=className;
    node.textContent=text;
    return node;
  };
  const button=(text,action)=>{
    const el=make('button','ghost',text);
    el.type='button';el.addEventListener('click',action);return el;
  };
  const intents={
    chat:'💬 誰かと話したい',
    empathy:'🤝 共感してほしい',
    listen:'👂 話を聞いてほしい',
    advice:'🙋 アドバイスがほしい',
    share:'😊 ただのつぶやき'
  };
  const intentLabel=make('label','km-intent-field');
  const intent=make('select','km-intent-select');
  intent.setAttribute('aria-label','投稿時の気持ち（任意）');
  for(const [value,label] of [['','投稿時の気持ち（任意）'],...Object.entries(intents)]){
    const option=make('option','',label);option.value=value;intent.append(option);
  }
  intentLabel.append(intent);
  compose.prepend(intentLabel);
  window.kmResponseIntent=()=>intent.value;
  window.kmResetResponseIntent=()=>{intent.value=''};
  window.kmAddResponseIntent=(post,header)=>{
    if(!Object.hasOwn(intents,post.response_intent))return;
    header.after(make('div','km-response-intent',intents[post.response_intent]));
  };

  const toolbar=make('div','km-topic-toolbar');
  const panel=make('section','km-topic-panel hide');
  panel.id='km-topic-participation';
  const answersButton=button('みんなの回答を見る',()=>toggleAnswers());
  const suggestionButton=button('お題を提案',()=>toggleSuggestions());
  for(const btn of [answersButton,suggestionButton]){
    btn.setAttribute('aria-controls',panel.id);
    btn.setAttribute('aria-expanded','false');
  }
  toolbar.append(answersButton,suggestionButton);
  topic.after(toolbar,panel);

  let mode=null,question=null,panelVersion=0,topicRequest=0,loadedDay=null,loadedUser=null;
  function closePanel(){
    panelVersion++;mode=null;question=null;
    panel.replaceChildren();panel.classList.add('hide');
    answersButton.setAttribute('aria-expanded','false');
    suggestionButton.setAttribute('aria-expanded','false');
  }
  function beginPanel(kind){
    closePanel();mode=kind;
    panel.classList.remove('hide');
    (kind==='answers'?answersButton:suggestionButton).setAttribute('aria-expanded','true');
    return panelVersion;
  }
  function isCurrent(version,uid){
    return version===panelVersion&&current?.id===uid;
  }
  function panelStatus(text){
    const el=make('p','small',text);
    el.setAttribute('role','status');return el;
  }
  function heading(title){
    const row=make('div','km-topic-panel-heading');
    row.append(make('strong','',title),button('閉じる',closePanel));
    return row;
  }
  window.kmResetParticipation=()=>{
    closePanel();window.kmResetResponseIntent();
    topicRequest++;loadedDay=null;loadedUser=null;
    window.kmTopicSetMember?.(window.kmTopicDay?.(),null);
  };
  window.kmRefreshMemberTopic=async()=>{
    const uid=current?.id;
    if(!uid||!client||!document.body.classList.contains('km-nav-ready'))return;
    const date=window.kmTopicDay(),request=++topicRequest;
    try{
      const {data,error}=await client.rpc('kimetomo_daily_member_topic',{p_day:date});
      if(request!==topicRequest||current?.id!==uid||error)return;
      loadedDay=date;loadedUser=uid;
      window.kmTopicSetMember(date,data);
    }catch(error){console.warn('メンバーのお題の取得:',error)}
  };
  window.addEventListener('km-nav-ready',()=>{
    suggestionButton.textContent=window.kmIsAdmin?'お題を提案・確認':'お題を提案';
    window.kmRefreshMemberTopic();
  });
  function refreshOnNewDay(){
    if(!document.hidden&&current&&(loadedUser!==current.id||loadedDay!==window.kmTopicDay()))window.kmRefreshMemberTopic();
  }
  document.addEventListener('visibilitychange',refreshOnNewDay);
  setInterval(refreshOnNewDay,60000);
  window.addEventListener('km-topic-change',event=>{
    if(mode==='answers'&&question!==event.detail)closePanel();
  });
  window.addEventListener('km-timeline-visibility',()=>{
    if(mode==='answers')closePanel();
  });

  function toggleAnswers(){
    if(mode==='answers'){closePanel();return}
    openAnswers();
  }
  function openAnswers(){
    if(!current||!client)return;
    const version=beginPanel('answers'),uid=current.id;
    question=window.kmTopicQuestion();
    const selected=question;
    panel.append(heading('みんなの回答'),make('p','km-topic-panel-question',selected),
      make('p','small','全メンバーに公開された回答'));
    const list=make('div','km-topic-answer-list');
    const status=panelStatus('回答を読み込み中…');
    const more=button('もっと見る',()=>load());
    more.classList.add('hide');
    panel.append(list,status,more);
    let cursor=null,loading=false,visible=0;
    async function load(){
      if(loading||!isCurrent(version,uid))return;
      loading=true;more.disabled=true;status.textContent='回答を読み込み中…';
      try{
        let query=client.from('kimetomo_timeline_posts').select('id,author_id,body,created_at')
          .eq('topic_question',selected).eq('women_only',false).eq('anonymous',false);
        if(cursor)query=query.or('created_at.lt.'+cursor.created_at+',and(created_at.eq.'+cursor.created_at+',id.lt.'+cursor.id+')');
        const {data,error}=await query.order('created_at',{ascending:false}).order('id',{ascending:false}).limit(21);
        if(error)throw error;
        if(!isCurrent(version,uid))return;
        const page=data.slice(0,20);
        const allowed=page.filter(post=>!window.kmIsBlocked?.(post.author_id)&&!window.kmIsMuted?.(post.author_id));
        const names=allowed.length?await window.timelineReadAuthors([...new Set(allowed.map(post=>post.author_id))]):new Map();
        if(!isCurrent(version,uid))return;
        for(const post of allowed){
          if(window.kmIsBlocked?.(post.author_id)||window.kmIsMuted?.(post.author_id))continue;
          const row=button('',async()=>{
            if(!isCurrent(version,uid))return;
            closePanel();await window.kmJumpToPost(post.id);
          });
          row.className='km-topic-answer';
          row.append(make('strong','',names.get(post.author_id)?.name||'メンバー'),
            make('span','km-topic-answer-body',post.body.slice(post.body.indexOf('\n')+1).trim()));
          list.append(row);visible++;
        }
        cursor=data.length>20?page.at(-1):null;
        more.classList.toggle('hide',!cursor);
        status.textContent=visible?'':cursor?'表示できる回答はまだありません。もっと見るから続けて探せます。':'まだ回答がありません。あなたも答えてみませんか？';
      }catch(error){
        if(isCurrent(version,uid)){
          status.textContent='回答を読み込めませんでした。もう一度お試しください。';
          more.classList.remove('hide');
        }
      }finally{loading=false;more.disabled=false}
    }
    load();
  }
  window.kmRefreshTopicAnswers=()=>{if(mode==='answers')openAnswers()};

  function toggleSuggestions(){
    if(mode==='suggestions'){closePanel();return}
    openSuggestions();
  }
  function openSuggestions(){
    if(!current||!client)return;
    const version=beginPanel('suggestions'),uid=current.id;
    panel.append(heading('みんなのお題を提案'));
    const description=make('p','small','1日1回、みんなに聞きたいことを提案できます。運営が確認してから日替わりのお題に採用します。');
    const form=make('form','km-topic-suggest-form');
    const input=make('input');input.type='text';input.maxLength=100;input.required=true;input.minLength=3;
    input.placeholder='例：最近うれしかったことは？';
    input.setAttribute('aria-label','提案したいお題');
    const send=make('button','','提案する');send.type='submit';
    const status=panelStatus('');
    form.append(input,send);panel.append(description,form,status);
    const history=make('div','km-topic-suggestion-list');
    const pending=make('div','km-topic-suggestion-list');
    panel.append(history,pending);
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(send.disabled||!isCurrent(version,uid))return;
      const value=input.value.trim();
      if(value.length<3){status.textContent='3文字以上で入力してください';return}
      if(!window.kmWarnOk?.(value))return;
      send.disabled=true;status.textContent='送信中…';
      try{
        const {error}=await client.from('kimetomo_topic_suggestions').insert({question:value});
        if(!isCurrent(version,uid))return;
        if(error)throw error;
        input.value='';status.textContent='お題を提案しました。採用状況はここで確認できます。';
        await Promise.all([loadHistory(),loadPending()]);
      }catch(error){
        if(isCurrent(version,uid))status.textContent=error.code==='23505'?'今日のお題は提案済みです。また明日提案できます。':'提案できませんでした。'+window.safeError(error);
      }finally{send.disabled=false}
    });
    async function loadHistory(){
      try{
        const {data,error}=await client.from('kimetomo_topic_suggestions').select('question,status,publish_on')
          .eq('user_id',uid).order('created_at',{ascending:false}).limit(5);
        if(!isCurrent(version,uid))return;
        if(error)throw error;
        history.replaceChildren();
        if(data.length)history.append(make('strong','small','あなたの提案'));
        for(const item of data){
          const label=item.status==='approved'?'採用日 '+item.publish_on:item.status==='rejected'?'見送り':'確認待ち';
          history.append(make('p','km-topic-suggestion-row',item.question+'　'+label));
        }
      }catch(error){if(isCurrent(version,uid))history.replaceChildren(panelStatus('提案の状況を読み込めませんでした。'))}
    }
    async function loadPending(){
      if(!window.kmIsAdmin)return;
      pending.replaceChildren(make('strong','small','管理者：確認待ちのお題'),panelStatus('読み込み中…'));
      try{
        const {data,error}=await client.from('kimetomo_topic_suggestions').select('id,question')
          .eq('status','pending').order('created_at',{ascending:true}).order('id',{ascending:true}).limit(20);
        if(!isCurrent(version,uid))return;
        if(error)throw error;
        pending.replaceChildren(make('strong','small','管理者：確認待ちのお題'));
        if(!data.length)pending.append(panelStatus('確認待ちのお題はありません。'));
        for(const item of data){
          const row=make('div','km-topic-suggestion-row');
          const actions=make('div','km-topic-review-actions');
          const approve=button('採用',()=>review(true)),reject=button('見送る',()=>review(false));
          const result=panelStatus('');
          actions.append(approve,reject);row.append(make('p','',item.question),actions,result);pending.append(row);
          async function review(accepted){
            if(!isCurrent(version,uid))return;
            approve.disabled=reject.disabled=true;
            try{
              const {data,error}=await client.rpc('kimetomo_review_topic',{p_id:item.id,p_approve:accepted});
              if(!isCurrent(version,uid))return;
              if(error)throw error;
              actions.remove();result.textContent=accepted?'採用日 '+data:'見送りました';
              await loadHistory();
            }catch(error){
              if(isCurrent(version,uid)){
                result.textContent='確認できませんでした。'+window.safeError(error);
                approve.disabled=reject.disabled=false;
              }
            }
          }
        }
        if(data.length===20)pending.append(button('確認待ちを再読み込み',loadPending));
      }catch(error){
        if(isCurrent(version,uid))pending.replaceChildren(panelStatus('確認待ちのお題を読み込めませんでした。'),button('再読み込み',loadPending));
      }
    }
    loadHistory();loadPending();
  }
  if(document.body.classList.contains('km-nav-ready')){
    suggestionButton.textContent=window.kmIsAdmin?'お題を提案・確認':'お題を提案';
    window.kmRefreshMemberTopic();
  }
})();

