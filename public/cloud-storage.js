/* Compatibility bridge: existing pages use shared authenticated server data. */
(function(){
  let documents,csrf,failed=false;
  function request(method,body){const xhr=new XMLHttpRequest();xhr.open(method,'/api/state',false);if(body){xhr.setRequestHeader('Content-Type','application/json');xhr.setRequestHeader('X-CSRF-Token',csrf);}xhr.send(body?JSON.stringify(body):null);let result;try{result=JSON.parse(xhr.responseText)}catch(e){throw Error('在线保存服务暂不可用，请保留页面并稍后重试。')}if(xhr.status===401){location.replace('/login');throw Error('请重新登录')}if(xhr.status>=400)throw Error(result.error||'在线保存失败');return result;}
  let initial;
  try{initial=request('GET');}catch(err){
    document.addEventListener('DOMContentLoaded',()=>{
      const panel=document.createElement('main');panel.style.cssText='max-width:560px;margin:80px auto;padding:28px;font:16px/1.8 system-ui';
      const h=document.createElement('h1');h.textContent='在线工作台暂时无法连接';
      const p=document.createElement('p');p.textContent='为避免误以为内容已保存，当前已停止编辑。请恢复网络后重新打开页面。';
      const b=document.createElement('button');b.textContent='重新连接';b.onclick=()=>location.reload();
      panel.append(h,p,b);document.body.replaceChildren(panel);
    });return;
  }
  documents=initial.documents;csrf=initial.csrf;
  let daily=JSON.stringify(documents.db.value.project_state[0]?.doc||{});
  function notify(message,error){let box=document.getElementById('onlineNotice');if(!box){box=document.createElement('div');box.id='onlineNotice';box.style.cssText='position:fixed;bottom:12px;left:12px;right:12px;z-index:10000;padding:10px 16px;border:1px solid #b9d8d1;border-radius:8px;background:#e6f3ed;color:#1b7a55;font:13px/1.6 system-ui;box-shadow:0 3px 20px #0001';document.body.appendChild(box);}box.textContent=message;box.style.background=error?'#fbeae6':'#e6f3ed';box.style.color=error?'#a8321f':'#1b7a55';}
  function failure(err){failed=true;const message=err.message; if(document.body)notify('保存未成功：'+message,true);else document.addEventListener('DOMContentLoaded',()=>notify('保存未成功：'+message,true));throw err;}
  const proto=Storage.prototype,get=proto.getItem,set=proto.setItem;
  proto.getItem=function(key){if(key==='bayer_daily_v3')return daily;if(key==='bayer_local_db_v1')return JSON.stringify(documents.db.value);if(key==='bayer_acceptance_v1')return JSON.stringify(documents.acceptance.value);return get.call(this,key);};
  proto.setItem=function(key,raw){if(key==='bayer_daily_v3'){daily=raw;return;}const name=key==='bayer_local_db_v1'?'db':key==='bayer_acceptance_v1'?'acceptance':null;if(!name)return set.call(this,key,raw);try{const value=JSON.parse(raw);if(JSON.stringify(value)===JSON.stringify(documents[name].value))return;if(failed)throw Error('请先导出备份并刷新页面后继续。');const saved=request('POST',{name,revision:documents[name].revision,value});documents[name]={revision:saved.revision,value};notify('已保存到在线工作台 · '+new Date().toLocaleTimeString('zh-CN'),false);}catch(err){failure(err);}};
  const draftPrefix='bayer_unsaved_v2:';
  let tabId=sessionStorage.getItem('bayer_draft_tab');if(!tabId){tabId=crypto.randomUUID();sessionStorage.setItem('bayer_draft_tab',tabId);}
  const prefix=draftPrefix+tabId+':',draftKey=prefix+Date.now();
  let recovered=[];
  for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key?.startsWith(draftPrefix)){try{recovered.push(JSON.parse(get.call(localStorage,key)));}catch(e){}}}
  recovered.sort((a,b)=>String(a.at).localeCompare(String(b.at)));
  function downloadDraft(draft){const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify({format:'bayer-unsaved-draft',...draft},null,2)],{type:'application/json'}));link.download='拜耳未保存草稿.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);}
  function showDraft(draft){const dialog=document.createElement('dialog');dialog.style.cssText='width:min(760px,90vw);border:1px solid #cad8e4;border-radius:12px;padding:24px';const title=document.createElement('h2');title.textContent='未保存内容（不会自动覆盖服务器）';const text=document.createElement('textarea');text.readOnly=true;text.style.cssText='width:100%;height:320px';text.value=JSON.stringify(draft.value,null,2);const download=document.createElement('button');download.textContent='导出未保存草稿';download.onclick=()=>downloadDraft(draft);const close=document.createElement('button');close.textContent='关闭';close.onclick=()=>dialog.close();dialog.append(title,text,download,close);dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();}
  const queue=window.WorkbenchStateQueue.create({initial:documents.db.value.project_state[0]?.doc||{},
    retain:draft=>{try{set.call(localStorage,draftKey,JSON.stringify(draft));}catch(err){notify('临时草稿保存失败，请保留页面并立即导出未保存内容。',true);}},
    clear:()=>localStorage.removeItem(draftKey),
    async send(changes){
      const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),30000);
      try{let response=await fetch('/api/project-state',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({changes}),signal:controller.signal});
        if(response.status===401||response.status===403){const fresh=await fetch('/api/state',{cache:'no-store',signal:controller.signal});if(!fresh.ok)throw Error('登录已失效。内容已保留，请在另一页面重新登录后重试保存。');csrf=(await fresh.json()).csrf;response=await fetch('/api/project-state',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({changes}),signal:controller.signal});}
        const result=await response.json();if(!response.ok)throw Error(result.error||'保存未成功，内容已保留');documents.db=result.document;return result.document.value.project_state[0].doc;
      }catch(err){if(err.name==='TypeError'||err.name==='AbortError')throw Error('网络中断或保存超时，内容已临时保留，请重试保存。');throw err;}finally{clearTimeout(timeout);}
    },
    synced:state=>{daily=JSON.stringify(state);window.dispatchEvent(new CustomEvent('workbench:state-synced',{detail:state}));},
    status:status=>{window.dispatchEvent(new CustomEvent('workbench:save-status',{detail:status}));if(!document.body)return;const message=status.phase==='saved'?'已保存到服务器 · '+new Date().toLocaleTimeString('zh-CN'):status.phase==='saving'?'正在后台保存，输入可继续':status.phase==='pending'?'有修改待保存，内容已临时保留':'尚未保存到服务器：'+status.message;notify(message,status.phase==='error');if(status.phase==='error'){const box=document.getElementById('onlineNotice');const retry=document.createElement('button');retry.textContent='重试保存';retry.onclick=()=>queue.flush().catch(()=>{});const draft=document.createElement('button');draft.textContent='查看未保存内容';draft.onclick=()=>showDraft({value:queue.snapshot(),at:new Date().toISOString()});box.append(' ',retry,' ',draft);}}
  });
  window.OnlineWorkbench={editable:true,failed:()=>failed||queue.failed(),
    stageState(state){daily=JSON.stringify(state);try{sessionStorage.setItem('bayer_ui_v1',JSON.stringify(Object.fromEntries(['date','view','tab','wkStart','mode'].filter(k=>Object.hasOwn(state,k)).map(k=>[k,state[k]]))));}catch(e){}queue.stage(state);},
    flushState:()=>queue.flush(),pending:()=>queue.pending(),composing:value=>queue.composing(value),
    async saveMinute(minute,action='create',expected=null){
      await queue.flush();
      const headers={'Content-Type':'application/json'};
      // Obtain the current session token; old tabs must not submit a stale token.
      const fresh=await fetch('/api/state',{cache:'no-store'});
      if(!fresh.ok)throw Error('登录已失效。请在另一页面重新登录，再回本页点击保存；当前填写内容仍保留。');
      const latest=await fresh.json();headers['X-CSRF-Token']=latest.csrf;
      const response=await fetch('/api/minutes',{method:'POST',headers,body:JSON.stringify({minute,action,expected})});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'保存失败，请重试；当前填写内容仍保留。');
      documents.db=result.document;csrf=latest.csrf;await queue.adopt(result.document.value.project_state[0].doc);
      return result;
    },
    async mutateReport(kind,key,action,expected){
      await queue.flush();
      const fresh=await fetch('/api/state',{cache:'no-store'});if(!fresh.ok)throw Error('登录已失效，请重新登录后重试。');const latest=await fresh.json();
      const response=await fetch('/api/reports',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':latest.csrf},body:JSON.stringify({kind,key,action,expected})});const result=await response.json();if(!response.ok)throw Error(result.error||'保存失败，请重试。');
      documents.db=result.document;csrf=latest.csrf;await queue.adopt(result.document.value.project_state[0].doc);
      return result.document.value.project_state[0].doc;
    },
    async loadMinutes(){
      await queue.flush();
      const response=await fetch('/api/state',{cache:'no-store'});
      if(!response.ok)throw Error('列表未刷新：请重新登录后重试。');
      const result=await response.json();documents=result.documents;csrf=result.csrf;await queue.adopt(result.documents.db.value.project_state[0].doc);return result.documents.db.value.project_state[0]?.doc?.uploadedMinutes||[];
    }
  };
  window.addEventListener('beforeunload',event=>{if(queue.pending()){event.preventDefault();event.returnValue='';}});
  window.addEventListener('online',()=>{if(queue.pending())queue.flush().catch(()=>{});});
  document.addEventListener('DOMContentLoaded',()=>{if(recovered.length){const box=document.createElement('div');box.style.cssText='padding:12px;background:#fff2d9;color:#714c17';const text=document.createElement('span');text.textContent='发现本浏览器未保存的内容；不会自动覆盖当前服务器数据。';const select=document.createElement('select');select.setAttribute('aria-label','选择未保存草稿');recovered.forEach((draft,i)=>{const option=document.createElement('option');option.value=i;option.textContent=(i+1)+' · '+draft.at;select.append(option);});select.value=String(recovered.length-1);const button=document.createElement('button');button.textContent='查看此前未保存内容';button.onclick=()=>showDraft(recovered[Number(select.value)]);box.append(text,select,button);document.body.prepend(box);}});
  document.addEventListener('DOMContentLoaded',()=>{
    if(document.getElementById('workbenchNavigation'))return;
    const style=document.createElement('style');style.textContent=`
#workbenchNavigation{position:relative;display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:12px 24px;margin:0;background:#12334b;color:#fff;border:0;box-sizing:border-box;font:13px/1.6 system-ui;box-shadow:none}
#workbenchNavigation .wb-brand{margin-right:12px;color:#fff;font-weight:700;white-space:nowrap}
#workbenchNavigation .wb-links{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
#workbenchNavigation a{display:inline-flex;align-items:center;white-space:nowrap;padding:7px 10px;margin:0;border:1px solid transparent;border-radius:6px;background:transparent;color:#fff;text-decoration:none;font:inherit}
#workbenchNavigation a:hover,#workbenchNavigation a[aria-current="page"]{background:#2c526b;border-color:#54738a}
#workbenchNavigation a:focus-visible,#workbenchNavigation button:focus-visible{outline:2px solid #fff;outline-offset:2px}
#workbenchNavigation .wb-account{margin-left:auto;display:flex;align-items:center;gap:12px;white-space:nowrap;color:#e4edf3}
#workbenchNavigation button{font:inherit;padding:5px 10px;margin:0;border:1px solid #7690a2;background:transparent;color:#fff;border-radius:5px;cursor:pointer}
@media(max-width:700px){#workbenchNavigation{padding:10px 12px;gap:8px}#workbenchNavigation .wb-links{order:3;flex-basis:100%;flex-wrap:nowrap;overflow-x:auto;padding-bottom:2px}#workbenchNavigation .wb-brand{margin-right:0}#workbenchNavigation .wb-account span{font-size:11px}}
`;document.head.appendChild(style);
    const bar=document.createElement('nav');bar.id='workbenchNavigation';bar.setAttribute('aria-label','工作台主导航');
    const brand=document.createElement('b');brand.className='wb-brand';brand.textContent='拜耳项目工作台';
    const links=document.createElement('div');links.className='wb-links';
    for(const [href,label] of [['/index.html#daily','日报工作台'],['/client.html','客户汇报'],['/index.html#minutes','会议纪要'],['/acceptance.html','功能验收'],['/product-acceptance.html','项目进度'],['https://map.ebcone.net/s/wp/e9ev3mDEyeCu','产品图谱'],['/key-information.html','关键信息登记']]){
      const a=document.createElement('a');a.href=href;a.textContent=label;if(href.startsWith('https:')){a.target='_blank';a.rel='noopener noreferrer';}links.appendChild(a);
    }
    function highlight(){for(const a of links.children){const u=new URL(a.href);const page=location.pathname==='/'?'/index.html':location.pathname;const selected=u.origin===location.origin&&u.pathname===page&&(!u.hash||(u.hash==='#minutes'?location.hash.startsWith('#minutes'):!location.hash.startsWith('#minutes')));if(selected)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}}
    highlight();window.addEventListener('hashchange',highlight);
    const account=document.createElement('div');account.className='wb-account';const status=document.createElement('span');status.textContent='已登录 · 内容在线保存';
    const logout=document.createElement('button');logout.id='onlineLogout';logout.type='button';logout.textContent='退出';
    logout.onclick=async()=>{try{await queue.flush();}catch(err){return;}const r=await fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:'{}'});if(r.ok)location.replace('/login');};
    account.append(status,logout);bar.append(brand,links,account);document.body.prepend(bar);
  });
})();
