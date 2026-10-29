/* Cross-week local issue ledger. Existing weekly issues are retained and migrated once. */
window.TicketBoard = (function(){
  const $ = id=>document.getElementById(id);
  const esc = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const statuses=['创建','处理中','待确认','结束'];
  const kinds=['需求','问题','Bug'];
  let editable=false, history=false, search='', filter='', message='', records=[];
  const host=$('ticketBoard');
  const modal=document.createElement('dialog');modal.className='ticket-dialog';document.body.appendChild(modal);
  function read(){const db=LocalStore.read();return Array.isArray(db.issue_tickets)?db.issue_tickets:[];}
  function persist(next){const db=LocalStore.read();db.issue_tickets=next;LocalStore.write(db);
    // LocalStore's legacy adapter suppresses write errors; verify before reporting success.
    if(JSON.stringify(read())!==JSON.stringify(next)) throw new Error('保存失败，请检查浏览器存储空间。');
    records=next;
  }
  const stamp=()=>new Date().toISOString();
  const date=value=>value ? new Date(value).toLocaleString('zh-CN',{hour12:false}) : '旧记录，时间未记录';
  function migrate(weeks){
    let next=read(), changed=false;
    for(const week of weeks||[]) for(const [i,r] of (week.doc?.issues||[]).entries()){
      if(![r.q,r.impact,r.action,r.owner,r.ddl].some(x=>String(x||'').trim()))continue;
      const source='weekly:'+week.week+':'+i;
      if(next.some(t=>t.source===source))continue;
      const at=week.updated_at||'';
      next.push({id:'legacy-'+encodeURIComponent(source),source,title:r.q||'待补充的问题',kind:'问题',description:r.impact||'',owner:r.owner||'',deadline:r.ddl||'',status:'处理中',progress:r.action||'旧周报迁入，待补充处理进度',createdAt:at,updatedAt:at,closedAt:'',events:[{at,status:'处理中',note:'从 '+week.week+' 期周报迁入。原始创建时间未记录。\n'+(r.action||''),owner:r.owner||'',deadline:r.ddl||''}]});changed=true;
    }
    if(changed)persist(next);else records=next;
  }
  function render(weeks,canEdit){
    if(canEdit!==undefined)editable=canEdit;
    try{migrate(weeks);}catch(e){message=e.message;}
    draw();
  }
  function draw(){
    const active=records.filter(t=>t.status!=='结束'),closed=records.filter(t=>t.status==='结束');
    const shown=(history?closed:active).filter(t=>(!filter||t.status===filter)&&(!search||[t.id,t.title,t.kind,t.owner,t.description,t.progress,...t.events.map(e=>e.note)].join(' ').toLowerCase().includes(search.toLowerCase()))).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
    host.innerHTML=`<div class="ticket-stats"><span>进行中 <b>${active.length}</b></span><span>已结束 <b>${closed.length}</b></span><span>全部记录 <b>${records.length}</b></span></div>
      <div class="ticket-tabs"><button type="button" data-tab="active" class="${!history?'selected':''}">进行中的问题</button><button type="button" data-tab="history" class="${history?'selected':''}">历史问题查询 (${closed.length})</button></div>
      <div class="ticket-tools"><input id="ticketSearch" aria-label="搜索问题记录" placeholder="搜索编号、标题、负责人或处理记录" value="${esc(search)}"><select id="ticketStatus" aria-label="筛选问题状态"><option value="">全部状态</option>${(history?['结束']:statuses.slice(0,3)).map(s=>`<option ${filter===s?'selected':''}>${s}</option>`).join('')}</select>${editable?'<button type="button" id="ticketNew">+ 记录新问题</button>':'<button type="button" id="ticketUnlock">解锁后记录 / 更新</button>'}<button type="button" class="ticket-secondary" id="ticketExport">导出问题记录</button>${editable?'<button type="button" class="ticket-secondary" id="ticketImport">导入问题记录</button>':''}</div>
      <p class="ticket-muted">${history?'这里保留所有已结束记录及完整处理过程，可查看详情；解锁后可重新打开。':'跨周持续跟踪；更新进度需填写处理说明，设为“结束”后自动归入历史问题。'} ${editable?'编辑已解锁，问题记录单独即时保存。':'查看无需解锁；点击“解锁编辑”即可新增和更新，无需额外密码。'}</p>
      <div class="ticket-toast" role="status">${esc(message)}</div><div class="tablewrap"><table class="ticket-table"><thead><tr><th>问题 / 需求</th><th>状态</th><th>最新进度</th><th>负责人 / 计划时间</th><th>操作</th></tr></thead><tbody>${shown.length?shown.map(t=>`<tr><td><small>${esc(t.id)} · ${esc(t.kind)}</small><strong>${esc(t.title)}</strong><small>${history?'结束':'创建'}：${esc(date(history?t.closedAt:t.createdAt))}</small></td><td><span class="ticket-status ${t.status==='结束'?'closed':''}">${esc(t.status)}</span></td><td>${esc(t.progress)}<br><small>${esc(date(t.updatedAt))}</small></td><td>${esc(t.owner||'待指派')}<br><small>${esc(t.deadline||'未设置计划时间')}</small></td><td><button type="button" data-detail="${esc(t.id)}">查看记录</button>${editable?` <button type="button" data-update="${esc(t.id)}">${t.status==='结束'?'重新打开 / 更新':'更新进度'}</button>`:''}</td></tr>`).join(''):`<tr><td colspan="5" class="ticket-empty">${search||filter?'没有匹配的记录，请调整查询条件。':history?'暂无已结束的问题记录。':'暂无进行中的问题，可解锁后记录新问题。'}</td></tr>`}</tbody></table></div>`;
    $('ticketSearch').oninput=e=>{const pos=e.target.selectionStart;search=e.target.value;draw();$('ticketSearch').focus();$('ticketSearch').setSelectionRange(pos,pos);};
    $('ticketStatus').onchange=e=>{filter=e.target.value;draw();};
    host.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{history=b.dataset.tab==='history';filter='';message='';draw();});
    host.querySelectorAll('[data-detail]').forEach(b=>b.onclick=()=>detail(b.dataset.detail));
    host.querySelectorAll('[data-update]').forEach(b=>b.onclick=()=>form(b.dataset.update));
    if($('ticketNew'))$('ticketNew').onclick=()=>form();
    if($('ticketUnlock'))$('ticketUnlock').onclick=()=>$('unlockBtn').click();
    $('ticketExport').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,issue_tickets:records},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='拜耳问题记录-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
    if($('ticketImport'))$('ticketImport').onclick=importFile;
  }
  function detail(id){
    const t=records.find(x=>x.id===id);if(!t)return;
    modal.innerHTML=`<h3>${esc(t.title)}</h3><p>${esc(t.kind)} · ${esc(t.status)} · ${esc(t.owner||'待指派')}</p><p class="ticket-muted">编号 ${esc(t.id)} · 计划时间 ${esc(t.deadline||'未设置')}</p><p class="ticket-detail-text">${esc(t.description||'暂无问题说明')}</p><h4>全过程记录（创建 → 处理 → 结束）</h4>${t.events.map(e=>`<div class="ticket-event"><time>${esc(date(e.at))}</time><b>${esc(e.status)}</b><p>${esc(e.note)}</p><small>负责人：${esc(e.owner||'待指派')} · 计划时间：${esc(e.deadline||'未设置')}</small></div>`).join('')}<div class="ticket-actions"><button type="button" id="ticketClose">关闭</button></div>`;
    $('ticketClose').onclick=()=>modal.close();modal.showModal();
  }
  function form(id){
    if(!editable)return;
    const t=records.find(x=>x.id===id);
    modal.innerHTML=`<h3>${t?'更新问题与处理进度':'记录新问题'}</h3><form id="ticketForm" class="ticket-form"><div class="ticket-fields">
      <label class="wide">标题<input name="title" required maxlength="200" value="${esc(t?.title||'')}" placeholder="简明描述遇到的需求、问题或 Bug"></label>
      <label>类型<select name="kind">${kinds.map(k=>`<option ${t?.kind===k?'selected':''}>${k}</option>`).join('')}</select></label>
      <label>状态<select name="status">${statuses.map(k=>`<option ${t?.status===k?'selected':''}>${k}</option>`).join('')}</select></label>
      <label>负责人<input name="owner" maxlength="100" value="${esc(t?.owner||'')}" placeholder="负责人或对接人"></label>
      <label>计划完成时间<input name="deadline" value="${esc(t?.deadline||'')}" maxlength="100" placeholder="如 2026-11-02 或待确认"></label>
      <label class="wide">问题说明<textarea name="description" maxlength="10000" placeholder="背景、影响、复现方式或需求说明">${esc(t?.description||'')}</textarea></label>
      <label class="wide">${t?'本次处理说明（必填）':'初始情况（必填）'}<textarea name="note" required maxlength="10000" placeholder="记录本次进展、处理措施、阻塞或结束结论"></textarea></label></div>
      <p class="ticket-muted">保存后保留本次时间、状态、负责人及说明；设为“结束”将自动归档。</p><p id="ticketError" class="ticket-error" role="alert"></p><div class="ticket-actions"><button type="button" class="ticket-secondary" id="ticketCancel">取消</button><button type="submit">保存记录</button></div></form>`;
    $('ticketCancel').onclick=()=>modal.close();
    $('ticketForm').onsubmit=e=>{
      e.preventDefault();if(!editable)return;
      const values=Object.fromEntries(new FormData(e.target));for(const k in values)values[k]=values[k].trim();
      if(!values.title||!values.note){$('ticketError').textContent='请填写标题及处理说明。';return;}
      const at=stamp();let next=read();const current=t?next.find(x=>x.id===t.id):null;
      if(t && JSON.stringify(current)!==JSON.stringify(t)){$('ticketError').textContent='该记录已在另一页面更新，请关闭并重新打开后编辑。';return;}
      const updated={...(t||{}),id:t?.id||'ISS-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,5),title:values.title,kind:values.kind,status:values.status,description:values.description,owner:values.owner,deadline:values.deadline,progress:values.note,createdAt:t?.createdAt||at,updatedAt:at,closedAt:values.status==='结束'?(t?.closedAt||at):'',events:[...(t?.events||[]),{at,status:values.status,note:values.note,owner:values.owner,deadline:values.deadline,title:values.title,kind:values.kind,description:values.description}]};
      if(t)next=next.map(x=>x.id===t.id?updated:x);else next.push(updated);
      try{persist(next);message=updated.status==='结束'?'已结束并归入历史问题查询。':'记录已保存。';modal.close();draw();}catch(err){$('ticketError').textContent=err.message;}
    };
    modal.showModal();
  }
  function valid(t){return t && typeof t.id==='string'&&t.id&&typeof t.title==='string'&&kinds.includes(t.kind)&&statuses.includes(t.status)&&['description','owner','deadline','progress','createdAt','updatedAt','closedAt'].every(k=>typeof t[k]==='string')&&Array.isArray(t.events)&&t.events.length>0&&t.events.every(e=>e&&typeof e.at==='string'&&statuses.includes(e.status)&&['note','owner','deadline'].every(k=>typeof e[k]==='string'));}
  function importFile(){
    const input=document.createElement('input');input.type='file';input.accept='.json';input.onchange=async()=>{try{
      const file=input.files[0];if(!file)return;const data=JSON.parse(await file.text());
      if(data.version!==1||!Array.isArray(data.issue_tickets)||!data.issue_tickets.every(valid)||new Set(data.issue_tickets.map(t=>t.id)).size!==data.issue_tickets.length)throw new Error('备份格式不正确，请选择“导出问题记录”生成的 JSON。');
      // Merge new IDs only; never silently replace more recent local history.
      const next=read(),existing=new Set(next.map(t=>t.id));const added=data.issue_tickets.filter(t=>!existing.has(t.id));
      persist(next.concat(added));message='已导入 '+added.length+' 条记录；已有编号保留本机版本。';draw();
    }catch(err){message=err.message;draw();}};input.click();
  }
  window.addEventListener('storage',e=>{if(e.key==='bayer_local_db_v1'){records=read();draw();}});
  return {render};
})();
