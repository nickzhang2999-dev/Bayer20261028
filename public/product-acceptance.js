window.SchemeProgress={mount:async function(root=document){
if(root._schemeMounted)return;root._schemeMounted=true;const host=root.nodeType===9?root.querySelector('main'):root;
const $=id=>root.querySelector('#'+id),KEY='bayer_product_acceptance_demo_v1';
const STATES=ProjectProgressStore.PLAN_STATES;
// Read old status names without rewriting saved records before an explicit save.
const statusOf=p=>p.status==='需求确认'?'需求确定':STATES.includes(p.status)?p.status:'';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let items=[],confirmId=null,timer;const listState=ProgressList.create();const drafts=new Map(),errors=new Map(),expected=new Map();const online=window.ProductPersistence;
if(!online||!window.ProjectProgressStore){$('saveHint').textContent='页面组件未完整加载，请刷新后重试；原有数据未变。';host.inert=true;return;}
if(online){host.inert=true;try{await online.ready;items=ProjectProgressStore.data.plans;$('saveHint').textContent='已连接服务器';}catch(e){$('saveHint').textContent=e.message;return;}host.inert=false;}else try{const data=JSON.parse(localStorage.getItem(KEY)||'{"items":[]}');if(!Array.isArray(data.items))throw Error();items=data.items;}catch(e){$('saveHint').textContent='本地记录读取失败，请保留原浏览器数据后重试';$('add').disabled=true;$('emptyAdd').disabled=true;return;}
$('status').innerHTML='<option value="">全部状态</option><option value="__empty">待填写</option>'+STATES.map(s=>`<option>${s}</option>`).join('');
function toast(text){$('toast').textContent=text;$('toast').style.display='block';clearTimeout(timer);timer=setTimeout(()=>$('toast').style.display='none',3000);}
async function persist(next,id,original){if(online){try{items=await online.save(id,next.find(i=>i.id===id),original);$('saveHint').textContent='已保存到服务器 · '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});return true;}catch(e){toast(e.message);$('saveHint').textContent=e.message;return false;}}try{localStorage.setItem(KEY,JSON.stringify({version:1,items:next}));items=next;$('saveHint').textContent='已保存至本地 · '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});return true;}catch(e){toast('保存失败，填写内容仍保留在当前页面，请重试');return false;}}
function safeLink(raw){try{const url=new URL(raw);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;}catch(e){return null;}}
function add(){$('search').value='';$('status').value='';const id=crypto.randomUUID();drafts.set(id,{id,name:'',activity:'',productManager:'',meetingConfirmed:'否',emailConfirmed:'否',status:'',expectedDate:'',link:'',tapdLink:'',notes:'',updatedAt:''});render();$('rows').querySelector(`[data-id="${id}"] input[data-field="name"]`).focus();}
function renderStatusBreakdown(plans, developments){
 const breakdown=$('statusBreakdown');
 if(!breakdown)return;
 const groups=[
  {title:'方案进度统计',records:plans,states:STATES,status:statusOf},
  {title:'开发进度统计',records:developments,states:ProjectProgressStore.DEV_STATES,status:record=>record.status}
 ];
 breakdown.innerHTML=groups.map(({title,records,states,status})=>{
  const counts=new Map(states.map(state=>[state,0]));
  for(const record of records){
   const state=status(record);
   const label=counts.has(state)?state:'待填写';
   counts.set(label,(counts.get(label)||0)+1);
  }
  if(title==='方案进度统计'&&!counts.has('待填写'))counts.set('待填写',0);
  return `<div class="progress-statistics-card">
   <div class="progress-statistics-heading"><h3>${title}</h3><span>共 <strong>${records.length}</strong> 条</span></div>
   <ul>${[...counts].map(([label,count])=>`<li>
    <span>${esc(label)}</span>
    <progress aria-hidden="true" max="${Math.max(1,records.length)}" value="${count}"></progress>
    <strong>${count}</strong>
   </li>`).join('')}</ul>
  </div>`;
 }).join('');
}
function render(){
 const active=items.filter(i=>!i.deletedAt),dev=window.ProjectProgressStore.data?.developments||[];$('stats').innerHTML=[[active.length,'方案总数'],[active.filter(i=>!statusOf(i)).length,'状态待填写'],[active.filter(ProjectProgressStore.eligible).length,'满足转入条件'],[dev.filter(i=>!i.deletedAt).length,'开发任务']].map(([n,t])=>`<div class="stat"><strong>${n}</strong><span>${t}</span></div>`).join('');
 renderStatusBreakdown(active,dev.filter(task=>!task.deletedAt));
 $('activeTab').classList.add('selected');
 const q=$('search').value.trim().toLowerCase(),status=$('status').value;
 const data=[...items,...[...drafts.values()].filter(d=>!items.some(i=>i.id===d.id))].filter(i=>!i.deletedAt).filter(i=>!q||[i.planNo,i.name,i.activity,i.productManager,i.notes,i.tapdLink].join(' ').toLowerCase().includes(q)).filter(i=>!status||(status==='__empty'?!statusOf(i):statusOf(i)===status));
 $('count').textContent=`匹配 ${data.length} / ${active.length} 条 · 方案`;$('empty').hidden=data.length>0||items.length>0||drafts.size>0;
 const visible=ProgressList.slice(listState,data,q+'|'+status,i=>drafts.has(i.id));
 $('rows').innerHTML=visible.map(i=>{const d=drafts.get(i.id),link=safeLink(i.link),badgeClass=i.status==='方案确定'?'green':statusOf(i)==='需求确定'?'blue':statusOf(i)==='方案编辑'?'orange':'';
 return `<tr data-id="${esc(i.id)}" class="${d?'editing':''}"><td data-label="编号">${esc(i.planNo||'保存后自动生成')}</td><td data-label="方案名称">${d?`<label><span class="field-label">方案名称（必填）</span><input data-field="name" aria-label="方案名称" maxlength="200" placeholder="填写产品需求名称" value="${esc(d.name)}"></label>`:`<span class="name">${esc(i.name)}</span>`}${errors.has(i.id)?`<div class="product-error" role="alert">${esc(errors.get(i.id))}</div>`:''}</td>
 <td data-label="归属活动">${d?`<label><span class="field-label">归属活动</span><input data-field="activity" aria-label="归属活动" maxlength="200" placeholder="手动填写" value="${esc(d.activity)}"></label>`:esc(i.activity||'未填写')}</td>
 <td data-label="产品经理">${d?`<label><span class="field-label">产品经理</span><input data-field="productManager" aria-label="产品经理" maxlength="200" placeholder="填写姓名" value="${esc(d.productManager)}"></label>`:esc(i.productManager||'未填写')}</td>
 <td data-label="方案链接">${d?`<label><span class="field-label">方案链接</span><input data-field="link" aria-label="方案链接" type="url" maxlength="4000" placeholder="https://…" value="${esc(d.link)}"></label><small>只填写链接，无需上传附件</small>`:link?`<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">查看方案 ↗</a><small>${esc(new URL(link).hostname)}</small>`:'<span class="empty">未填写方案链接</span>'}</td>
 <td data-label="TAPD">${d?`<label><span class="field-label">TAPD</span><input data-field="tapdLink" aria-label="TAPD 链接" type="url" maxlength="4000" placeholder="https://…" value="${esc(d.tapdLink||'')}"></label>`:safeLink(i.tapdLink)?`<a href="${esc(safeLink(i.tapdLink))}" target="_blank" rel="noopener noreferrer">打开 TAPD ↗</a><small>${esc(new URL(safeLink(i.tapdLink)).hostname)}</small>`:'<span class="empty">未填写 TAPD</span>'}</td>
 <td data-label="状态">${d?`<label><span class="field-label">需求状态</span><select data-field="status" aria-label="需求状态"><option value="">请选择状态</option>${STATES.map(s=>`<option ${s===d.status?'selected':''}>${s}</option>`).join('')}</select></label>`:`<span class="badge product-status ${badgeClass}">${esc(statusOf(i)||(i.status?'待重新选择':'待填写'))}</span>`}</td>
 <td data-label="需求提出时间">${d?`<label><span class="field-label">需求提出时间</span><input type="date" aria-label="需求提出时间" data-field="expectedDate" value="${esc(d.expectedDate||'')}"></label>`:esc(i.expectedDate||'未填写')}</td>
 ${[['meetingConfirmed' ,'会议确认'],['emailConfirmed','邮件确认']].map(([key,label])=>`<td data-label="${label}">${d?`<label><span class="field-label">${label}</span><select data-field="${key}" aria-label="${label}"><option ${(d[key]||'否')==='否'?'selected':''}>否</option><option ${d[key]==='是'?'selected':''}>是</option></select></label>`:esc(i[key]||'否')}</td>`).join('')}
 <td data-label="备注">${d?`<label><span class="field-label">备注</span><textarea data-field="notes" aria-label="方案备注" maxlength="5000" rows="3" placeholder="填写需补充说明的特殊情况">${esc(d.notes||'')}</textarea></label>`:`<div class="plan-notes">${esc(i.notes||'未填写')}</div>`}</td>
 <td class="product-date" data-label="最近保存">${i.updatedAt?esc(new Date(i.updatedAt).toLocaleString('zh-CN')):'尚未保存'}</td>
 <td>${d?`<button class="primary" data-action="save">保存</button><button data-action="cancel">取消</button>`:`<button data-action="edit">编辑</button><button class="danger-text" data-action="delete">删除</button><button data-action="transfer" ${!ProjectProgressStore.eligible(i)||ProjectProgressStore.data.developments.some(r=>r.sourcePlanId===i.id&&!r.deletedAt)?'disabled':''} title="需方案确定、会议确认和邮件确认均为是；不会重复转入">${ProjectProgressStore.data.developments.some(r=>r.sourcePlanId===i.id&&!r.deletedAt)?'已进入开发':'进入开发'}</button>`}${confirmId===i.id?'<div class="confirm-delete">确认删除此方案？<br><button data-action="confirmDelete">确认删除</button><button data-action="keep">保留</button></div>':''}</td></tr>`;
 }).join('')||($('empty').hidden?`<tr><td colspan="13">没有符合筛选条件的需求。</td></tr>`:'');
 const oldFooter=$('planPanel').querySelector('.progress-list-footer');if(oldFooter)oldFooter.remove();$('planPanel').append(ProgressList.controls(listState,data.length,visible.length,render));
}
async function save(id){const d=drafts.get(id);if(!d)return;const next={...d,name:d.name.trim(),activity:d.activity.trim(),productManager:(d.productManager||'').trim(),link:d.link.trim(),tapdLink:(d.tapdLink||'').trim(),notes:d.notes||'',updatedAt:new Date().toISOString()};let error='';if(!next.name)error='请填写方案名称。';else if(next.link&&!safeLink(next.link))error='请输入完整的 http:// 或 https:// 链接，不能包含账号或密码。';else if(next.tapdLink&&!safeLink(next.tapdLink))error='请输入完整的 TAPD http:// 或 https:// 链接，不能包含账号或密码。';else if(next.status&&!STATES.includes(next.status))error='请选择有效状态。';if(['meetingConfirmed','emailConfirmed'].some(k=>next[k]!==undefined&&!['是','否'].includes(next[k])))error='确认项请选择是或否。';if(error){errors.set(id,error);render();return;}const all=items.some(i=>i.id===id)?items.map(i=>i.id===id?next:i):[next,...items];if(await persist(all,id,expected.get(id))){drafts.delete(id);errors.delete(id);render();toast(online?'产品需求已保存到服务器':'产品需求已保存至本地');}}
function remember(e){const field=e.target.dataset.field,row=e.target.closest('[data-id]');if(row&&field&&drafts.has(row.dataset.id)){drafts.get(row.dataset.id)[field]=e.target.value;$('saveHint').textContent='有未保存的编辑，请点击保存';}}
$('rows').addEventListener('input',remember);$('rows').addEventListener('change',remember);
$('rows').onclick=async e=>{const button=e.target.closest('[data-action]');if(!button)return;const id=button.closest('[data-id]').dataset.id,item=items.find(i=>i.id===id);switch(button.dataset.action){case'transfer':try{await ProjectProgressStore.transfer(id);items=ProjectProgressStore.data.plans;render();toast('已创建开发任务，原方案继续保留');window.showProjectTab('development');}catch(err){toast(err.message);}break;case'edit':expected.set(id,structuredClone(item));drafts.set(id,{...item,status:statusOf(item)});render();break;case'save':save(id);break;case'cancel':drafts.delete(id);errors.delete(id);render();break;case'delete':confirmId=id;render();break;case'keep':confirmId=null;render();break;case'confirmDelete':if(await persist(items.map(i=>i.id===id?{...i,deletedAt:new Date().toISOString()}:i),id,item)){confirmId=null;render();toast('方案已删除');}break;}};
$('add').onclick=add;$('emptyAdd').onclick=add;$('activeTab').onclick=()=>{confirmId=null;render();};$('search').oninput=render;$('status').onchange=render;$('clear').onclick=()=>{$('search').value='';$('status').value='';render();};
window.addEventListener('project-progress-updated',e=>{items=e.detail.plans;render();});
window.addEventListener('beforeunload',e=>{if(drafts.size){e.preventDefault();e.returnValue='';}});render();
}};
if(document.getElementById('planPanel'))SchemeProgress.mount();
