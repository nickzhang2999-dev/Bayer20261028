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
  window.OnlineWorkbench={editable:true,failed:()=>failed,
    async saveMinute(minute,action='create',expected=null){
      const headers={'Content-Type':'application/json'};
      // Obtain the current session token; old tabs must not submit a stale token.
      const fresh=await fetch('/api/state',{cache:'no-store'});
      if(!fresh.ok)throw Error('登录已失效。请在另一页面重新登录，再回本页点击保存；当前填写内容仍保留。');
      const latest=await fresh.json();headers['X-CSRF-Token']=latest.csrf;
      const response=await fetch('/api/minutes',{method:'POST',headers,body:JSON.stringify({minute,action,expected})});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'保存失败，请重试；当前填写内容仍保留。');
      function withoutMinutes(value){const copy=JSON.parse(JSON.stringify(value));delete copy.project_state[0].doc.uploadedMinutes;return JSON.stringify(copy);}
      if(withoutMinutes(documents.db.value)===withoutMinutes(result.document.value)){
        documents.db=result.document;csrf=latest.csrf;
      }
      return result;
    },
    async mutateReport(kind,key,action,expected){
      const fresh=await fetch('/api/state',{cache:'no-store'});if(!fresh.ok)throw Error('登录已失效，请重新登录后重试。');const latest=await fresh.json();
      const response=await fetch('/api/reports',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':latest.csrf},body:JSON.stringify({kind,key,action,expected})});const result=await response.json();if(!response.ok)throw Error(result.error||'保存失败，请重试。');
      function withoutRecord(value){const copy=JSON.parse(JSON.stringify(value));const doc=copy.project_state[0].doc;for(const field of (kind==='daily'?['texts','archives','editing']:['weeks'])){if(doc[field])delete doc[field][key];}if(doc.deletedReports?.[kind])delete doc.deletedReports[kind][key];if(doc.deletedReports){for(const k of Object.keys(doc.deletedReports))if(!Object.keys(doc.deletedReports[k]).length)delete doc.deletedReports[k];if(!Object.keys(doc.deletedReports).length)delete doc.deletedReports;}return JSON.stringify(copy);}
      if(withoutRecord(documents.db.value)===withoutRecord(result.document.value)){documents.db=result.document;csrf=latest.csrf;}
      return result.document.value.project_state[0].doc;
    },
    async loadMinutes(){
      const response=await fetch('/api/state',{cache:'no-store'});
      if(!response.ok)throw Error('列表未刷新：请重新登录后重试。');
      const result=await response.json();return result.documents.db.value.project_state[0]?.doc?.uploadedMinutes||[];
    }
  };
  document.addEventListener('DOMContentLoaded',()=>{const bar=document.createElement('div');bar.style.cssText='display:flex;gap:14px;align-items:center;flex-wrap:wrap;padding:10px 20px;background:#12334b;color:white;font:13px system-ui';bar.innerHTML='<b>在线工作台</b><a href="/index.html#daily" style="color:white">日报与会议纪要</a><a href="/client.html" style="color:white">客户周报与问题记录</a><a href="/acceptance.html" style="color:white">功能验收</a><span style="margin-left:auto">已登录 · 内容在线保存</span><button id="onlineLogout" style="font:inherit;padding:4px 10px;border:1px solid #527084;background:transparent;color:white;border-radius:5px;cursor:pointer">退出</button>';document.body.prepend(bar);bar.querySelector('button').onclick=async()=>{const r=await fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:'{}'});if(r.ok)location.replace('/login');};});
})();
