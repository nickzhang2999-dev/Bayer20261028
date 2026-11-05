/* Product acceptance uses its own collection inside the existing protected backup document. */
window.ProductPersistence=(()=>{
  let busy=false;
  const fields=['id','name','activity','productManager','status','link','meetingConfirmed','proposalSubmitted','emailConfirmed','updatedAt','deletedAt'];
  const normalize=r=>{if(!r)return null;const value={...r};delete value.planNo;for(const k of fields)value[k]=r[k]||(window.ProductPlanFields.confirmations.includes(k)?'否':'');return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)));};
  const equal=(a,b)=>JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
  async function state(){const r=await fetch('/api/state',{cache:'no-store'});if(!r.ok)throw Error('连接或登录已失效，填写内容仍保留，请重新登录后重试。');return r.json();}
  async function write(s,value){return fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':s.csrf},body:JSON.stringify({name:'acceptance',revision:s.documents.acceptance.revision,value})});}
  const ready=(async()=>{for(let attempt=0;attempt<5;attempt++){
    const s=await state(),value=structuredClone(s.documents.acceptance.value),collection=value.productAcceptance||{items:[]};
    if(!(collection.items||[]).some(i=>!i.planNo))return collection.items;
    value.productAcceptance=window.ProductPlanFields.numbered(collection);const r=await write(s,value);if(r.status===409)continue;
    if(!r.ok)throw Error('编号暂未生成，请稍后刷新；原有方案未被覆盖。');return value.productAcceptance.items;
  }throw Error('其他页面正在保存，请稍后刷新生成编号。');})();
  async function save(id,record,expected){
    if(busy)throw Error('正在保存另一条记录，请稍后重试。');busy=true;
    try{for(let attempt=0;attempt<3;attempt++){
      const s=await state(),doc=s.documents.acceptance,value=structuredClone(doc.value);
      const items=value.productAcceptance?.items||[],found=items.find(i=>i.id===id);
      if(!equal(found,expected)&&!equal(found,record))throw Error('此产品需求已被其他页面修改，已阻止覆盖。请保留当前填写并刷新核对。');
      const updated={...found,...record,planNo:found?.planNo||''};if(!record.deletedAt)delete updated.deletedAt;
      const next=found?items.map(i=>i.id===id?updated:i):[updated,...items];
      value.productAcceptance=window.ProductPlanFields.numbered({...(value.productAcceptance||{}),version:1,items:next});
      const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':s.csrf},body:JSON.stringify({name:'acceptance',revision:doc.revision,value})});
      if(r.status===409)continue;const result=await r.json();if(!r.ok)throw Error(result.error||'保存失败，请重试。');return value.productAcceptance.items;
    }throw Error('其他页面正在保存，请稍后重试；当前填写内容仍保留。');}finally{busy=false;}
  }
  return {ready,save};
})();
