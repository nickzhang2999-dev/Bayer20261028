/* Project design and delivery are separate collections; legacy records remain intact. */
(function(){
 const PLAN_STATES=['需求待定','需求确定','方案编辑','方案确定'];
 const DEV_STATES=['待排期','开发中','暂停','延期中','测试中','已上线'];
 const clone=x=>structuredClone(x),stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stable(v)])):x,canon=x=>JSON.stringify(stable(x===undefined?null:x));
 const same=(a,b)=>canon(a)===canon(b);
 const eligible=p=>!!p&&!p.deletedAt&&p.status==='方案确定'&&['meetingConfirmed','emailConfirmed'].every(k=>p[k]==='是');
 let data=null,busy=false;
 async function state(){const r=await fetch('/api/state',{cache:'no-store'});if(!r.ok)throw Error('连接或登录已失效，请保留填写内容后重试。');return r.json();}
 function adopt(value){data=clone(value);window.dispatchEvent(new CustomEvent('project-progress-updated',{detail:clone(data)}));return data;}
 function initial(value){const source=value.productAcceptance||{items:[]},numbered=ProductPlanFields.numbered(source);return {schemaVersion:1,plans:numbered.items.map(p=>({...p,status:'',expectedDate:p.expectedDate||''})),developments:[],nextPlanNumber:numbered.nextPlanNumber,nextDevelopmentNumber:1,initializedAt:new Date().toISOString()};}
 async function transaction(change){if(busy)throw Error('正在保存，请稍后重试；填写内容仍保留。');busy=true;try{
  for(let i=0;i<5;i++){
   const s=await state(),doc=s.documents.acceptance,value=clone(doc.value),root=value.projectProgress||initial(value);change(root);value.projectProgress=root;
   const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':s.csrf},body:JSON.stringify({name:'acceptance',revision:doc.revision,value})});if(r.status===409)continue;const body=await r.json();if(!r.ok)throw Error(body.error||'保存失败，填写内容仍保留。');return adopt(root);
  }throw Error('其他页面正在更新，已阻止覆盖，请稍后重试。');
 }finally{busy=false;}}
 const ready=(async()=>{const s=await state();if(s.documents.acceptance.value.projectProgress)return adopt(s.documents.acceptance.value.projectProgress);return transaction(()=>{});})();
 async function refresh(){await ready;const s=await state();return adopt(s.documents.acceptance.value.projectProgress);}
 function assertExpected(found,expected){if(!same(found,expected))throw Error('这条记录已被其他页面修改，已阻止覆盖。请保留内容并刷新核对。');}
 async function savePlan(id,record,expected){await ready;return transaction(root=>{const found=root.plans.find(p=>p.id===id);assertExpected(found,expected);if(!record.name?.trim())throw Error('请填写方案名称');if(record.status&&!PLAN_STATES.includes(record.status))throw Error('请选择有效的方案状态');if(record.expectedDate&&!/^\d{4}-\d{2}-\d{2}$/.test(record.expectedDate))throw Error('需求提出时间不正确');
  if(record.tapdLink){let url;try{url=new URL(record.tapdLink);}catch(e){throw Error('请输入完整的 TAPD 链接');}if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('TAPD 链接必须是 http 或 https，且不能包含账号密码');}if(record.notes&&typeof record.notes!=='string')throw Error('备注格式不正确');
  const updated={...record,planNo:found?.planNo||''};const rows=found?root.plans.map(p=>p.id===id?updated:p):[updated,...root.plans];const numbered=ProductPlanFields.numbered({items:rows,nextPlanNumber:root.nextPlanNumber});root.plans=numbered.items;root.nextPlanNumber=numbered.nextPlanNumber;
 });}
 async function transfer(planId){await ready;return transaction(root=>{const p=root.plans.find(p=>p.id===planId);if(!eligible(p))throw Error('需满足：方案确定、会议确认是、邮件确认是，才可转入开发。');if(root.developments.some(d=>d.sourcePlanId===planId&&!d.deletedAt))throw Error('该方案已有开发任务，不会重复创建。');root.developments.unshift({id:crypto.randomUUID(),devNo:'DEV-'+String(root.nextDevelopmentNumber++).padStart(4,'0'),name:p.name,status:'待排期',start:'',end:'',notes:'',sourcePlanId:p.id,sourcePlanNo:p.planNo,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});});}
 async function saveDevelopment(record,expected){await ready;return transaction(root=>{const found=root.developments.find(p=>p.id===record.id);assertExpected(found,expected);if(!record.name?.trim())throw Error('请填写方案名称');if(!DEV_STATES.includes(record.status))throw Error('请选择有效的开发状态');for(const k of ['start','end'])if(record[k]&&!/^\d{4}-\d{2}-\d{2}$/.test(record[k]))throw Error('请选择有效的起止日期');if(record.start&&record.end&&record.start>record.end)throw Error('开始日期不能晚于结束日期');const updated={...record,devNo:found?.devNo||'DEV-'+String(root.nextDevelopmentNumber++).padStart(4,'0'),updatedAt:new Date().toISOString()};if(found){updated.sourcePlanId=found.sourcePlanId;updated.sourcePlanNo=found.sourcePlanNo;}root.developments=found?root.developments.map(p=>p.id===record.id?updated:p):[updated,...root.developments];});}
 window.ProjectProgressStore={ready,refresh,savePlan,saveDevelopment,transfer,eligible,PLAN_STATES,DEV_STATES,get data(){return data;}};
 window.ProductPersistence={ready:ready.then(r=>r.plans),save:async(id,record,expected)=>(await savePlan(id,record,expected)).plans};
})();
