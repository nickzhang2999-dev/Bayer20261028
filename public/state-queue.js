/* One asynchronous writer per page. Never replace unrelated server records. */
(function(root){
 const clone=value=>JSON.parse(JSON.stringify(value));
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const uiKeys=['date','view','tab','wkStart','mode'];
 const maps=new Set(['texts','archives','editing','weeks','deletedReports']);
 function diff(before,after){
  const changes=[];
  function add(path,a,b,had,has){if(had!==has||!equal(a,b))changes.push({path,hadBefore:had,before:had?a:null,hasAfter:has,after:has?b:null});}
  for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
   if(uiKeys.includes(key))continue;
   if(maps.has(key)&&before[key]&&after[key]&&typeof before[key]==='object'&&typeof after[key]==='object'){
    for(const id of new Set([...Object.keys(before[key]),...Object.keys(after[key])]))add([key,id],before[key][id],after[key][id],Object.hasOwn(before[key],id),Object.hasOwn(after[key],id));
   }else add([key],before[key],after[key],Object.hasOwn(before,key),Object.hasOwn(after,key));
  }
  return changes;
 }
 function at(value,path){let parent=value;for(const key of path.slice(0,-1))parent=parent?.[key];const key=path[path.length-1];return {exists:!!parent&&Object.hasOwn(parent,key),value:parent?.[key]};}
 function apply(value,changes){const result=clone(value);for(const c of changes){let parent=result;for(const key of c.path.slice(0,-1))parent=parent[key]||(parent[key]={});if(c.hasAfter)parent[c.path.at(-1)]=clone(c.after);else delete parent[c.path.at(-1)];}return result;}
 function create(options){
  let base=clone(options.initial),latest=clone(base),timer=null,running=null,error=null,lastEdit=0,composing=false;
  const wait=options.delay??900;
  const pending=()=>diff(base,latest).length>0;
  function emit(phase,message){options.status?.({phase,message,pending:pending(),state:clone(latest)});}
  function retain(){if(pending())options.retain?.({base:clone(base),value:clone(latest),at:new Date().toISOString()});else options.clear?.();}
  function schedule(){clearTimeout(timer);if(!error&&!composing&&pending())timer=setTimeout(()=>one().catch(()=>{}),Math.max(0,wait-(Date.now()-lastEdit)));}
  async function one(){
   if(running)return running;
   if(!pending()){emit('saved');return;}
   const sent=clone(latest),changes=diff(base,sent);emit('saving');
   running=(async()=>{try{
    const server=await Promise.resolve().then(()=>options.send(changes));
    const newer=diff(sent,latest);
    for(const change of newer){const value=at(server,change.path);if(value.exists!==change.hadBefore||!equal(value.value,change.hadBefore?change.before:undefined))throw Error('这条记录已在其他页面修改。未保存内容已保留，请先核对后再保存。');}
    const ui=Object.fromEntries(uiKeys.filter(k=>Object.hasOwn(latest,k)).map(k=>[k,latest[k]]));base=clone(server);latest=Object.assign(apply(server,newer),ui);error=null;retain();options.synced?.(clone(latest));emit(pending()?'pending':'saved');
   }catch(err){error=err;retain();emit('error',err.message||'暂时无法保存，内容已保留');throw err;}finally{running=null;schedule();}})();
   return running;
  }
  return {stage(value){latest=clone(value);lastEdit=Date.now();retain();emit(error?'error':pending()?'pending':'saved',error?.message);schedule();},
   async flush(){clearTimeout(timer);error=null;if(running)await running;while(pending())await one();emit('saved');},
   pending,failed:()=>!!error,
   composing(value){composing=value;if(!value)schedule();},
   async adopt(server){if(pending())throw Error('请先保存当前修改，再执行该操作。');const ui=Object.fromEntries(uiKeys.filter(k=>Object.hasOwn(latest,k)).map(k=>[k,latest[k]]));base=clone(server);latest=Object.assign(clone(server),ui);options.synced?.(clone(latest));},
   snapshot:()=>clone(latest)
  };
 }
 const api={create,diff,apply};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.WorkbenchStateQueue=api;
})(typeof window!=='undefined'?window:globalThis);
