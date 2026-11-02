/* Acceptance-only persistence; legacy records and other workbench documents stay intact. */
window.AcceptancePersistence=(()=>{
  const catalog=window.ACCEPTANCE_CATALOG,hash=catalog.sha256;
  const fields=['po','owner','planned','released','featureStatus','acceptance','feedback'];
  let baseline={},busy=false;
  const project=record=>Object.fromEntries(fields.map(k=>[k,record?.[k]??(k==='acceptance'?'未验收':'')]));
  const equal=(a,b)=>JSON.stringify(project(a))===JSON.stringify(project(b));
  async function state(){const r=await fetch('/api/state',{cache:'no-store'});if(!r.ok)throw Error('登录或保存服务不可用，请重新登录后重试，当前填写内容仍保留。');return r.json();}
  function records(value){return value.catalogs?.[hash]?.items||[];}
  const ready=state().then(s=>{const value=s.documents.acceptance.value;baseline=Object.fromEntries(records(value).map(i=>[i.id,project(i)]));return {records:baseline,roster:value.catalogs?.[hash]?.roster||[]};});
  async function save(id,incoming,roster){
    if(busy)throw Error('另一条记录正在保存，请稍后重试。');busy=true;
    try{
      for(let attempt=0;attempt<3;attempt++){
        const s=await state(),doc=s.documents.acceptance,value=structuredClone(doc.value);
        const current=value.catalogs?.[hash],found=current?.items?.find(i=>i.id===id);
        if(id&&!equal(found,baseline[id])&&!equal(found,incoming))throw Error('这条记录已被其他页面更新。你的填写仍保留，请先导出，再刷新核对，避免覆盖。');
        const byId=Object.fromEntries((current?.items||[]).map(i=>[i.id,i]));
        if(id)byId[id]={...byId[id],...project(incoming)};
        const entry={source:catalog.source,sourceHash:hash,items:catalog.items.map(i=>({...i,...project(byId[i.id])})),roster:[...new Set([...(current?.roster||[]),...roster])]};
        value.catalogs={...(value.catalogs||{}),[hash]:entry};
        const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':s.csrf},body:JSON.stringify({name:'acceptance',revision:doc.revision,value})});
        if(r.status===409)continue;
        const result=await r.json();if(!r.ok)throw Error(result.error||'在线保存失败，请重试。');
        baseline=Object.fromEntries(entry.items.map(i=>[i.id,project(i)]));return {records:baseline,roster:entry.roster};
      }
      throw Error('其他页面正在更新，请稍后重试；当前填写内容仍保留。');
    }finally{busy=false;}
  }
  return {ready,save};
})();
