/* Incremental list display changes only the visible slice, never the saved records. */
(function(){
 function create(){return {size:20,limit:20,key:null};}
 function slice(state,rows,key,pinned=()=>false){if(state.key!==key){state.key=key;state.limit=state.size;}return rows.filter((r,i)=>i<state.limit||pinned(r));}
 function controls(state,total,shown,onChange){const bar=document.createElement('div');bar.className='progress-list-footer';const summary=document.createElement('span');summary.textContent=`已显示 ${shown} / ${total} 条`;summary.setAttribute('role','status');const label=document.createElement('label');label.textContent='每次显示 ';const select=document.createElement('select');select.setAttribute('aria-label','每次显示条数');for(const n of [20,50,100]){const option=document.createElement('option');option.value=n;option.textContent=n+' 条';option.selected=n===state.size;select.append(option);}select.onchange=()=>{state.size=Number(select.value);state.limit=state.size;onChange();};label.append(select);const more=document.createElement('button');more.type='button';more.textContent=shown<total?`加载更多（${state.size} 条）`:'已显示全部';more.disabled=shown>=total;more.onclick=()=>{state.limit+=state.size;onChange();};bar.append(summary,label,more);return bar;}
 window.ProgressList={create,slice,controls};
})();
