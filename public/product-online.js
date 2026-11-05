/* Product acceptance uses its own collection inside the existing protected backup document. */
window.ProductPersistence=(()=>{
  let busy=false;
  const fields=['id','name','activity','productManager','status','link','updatedAt','deletedAt'];
  const normalize=r=>r?Object.fromEntries(fields.map(k=>[k,r[k]||''])):null;
  const equal=(a,b)=>JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
  async function state(){const r=await fetch('/api/state',{cache:'no-store'});if(!r.ok)throw Error('连接或登录已失效，填写内容仍保留，请重新登录后重试。');return r.json();}
  const ready=state().then(s=>s.documents.acceptance.value.productAcceptance?.items||[]);
  async function save(id,record,expected){
    if(busy)throw Error('正在保存另一条记录，请稍后重试。');busy=true;
    try{for(let attempt=0;attempt<3;attempt++){
      const s=await state(),doc=s.documents.acceptance,value=structuredClone(doc.value);
      const items=value.productAcceptance?.items||[],found=items.find(i=>i.id===id);
      if(!equal(found,expected)&&!equal(found,record))throw Error('此产品需求已被其他页面修改，已阻止覆盖。请保留当前填写并刷新核对。');
      const next=found?items.map(i=>i.id===id?record:i):[record,...items];
      value.productAcceptance={...(value.productAcceptance||{}),version:1,items:next};
      const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':s.csrf},body:JSON.stringify({name:'acceptance',revision:doc.revision,value})});
      if(r.status===409)continue;const result=await r.json();if(!r.ok)throw Error(result.error||'保存失败，请重试。');return next;
    }throw Error('其他页面正在保存，请稍后重试；当前填写内容仍保留。');}finally{busy=false;}
  }
  return {ready,save};
})();
