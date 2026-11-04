/* Full backups read server state; previews never write business data. */
(function(){
 const by=id=>document.getElementById(id),online=!!window.OnlineWorkbench;
 const notice=text=>by('backupNotice').textContent=text;
 async function request(path,data){const state=await fetch('/api/state',{cache:'no-store'});if(!state.ok)throw Error('请重新登录后重试，当前数据未改动。');const current=await state.json();const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':current.csrf},body:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw Error(result.error||'备份操作失败');return result;}
 function download(path){if(!online){notice('请在在线工作台或恢复环境中执行完整备份；当前静态预览不连接服务器。');return;}const link=document.createElement('a');link.href=path;link.download='';document.body.append(link);link.click();link.remove();notice('已请求服务器导出最新备份，请检查浏览器下载列表。导出不会修改数据。');}
 by('exportAll').onclick=()=>download('/api/backup/data');by('exportStructure').onclick=()=>download('/api/backup/structure');
 by('importAll').onclick=()=>{if(!online){notice('请先通过结构包启动恢复环境，再导入完整数据备份。');return;}by('fileInput').click();};
 by('fileInput').onchange=async event=>{
  const file=event.target.files[0];event.target.value='';if(!file)return;
  try{if(file.size>512*1024*1024)throw Error('备份超过 512 MB，请检查文件。');const backup=JSON.parse(await file.text());if(typeof saveTimer!=='undefined')clearTimeout(saveTimer);if(typeof CLOUD!=='undefined'){for(let i=0;CLOUD.saving&&i<100;i++)await new Promise(resolve=>setTimeout(resolve,20));if(CLOUD.dirty)await pushCloud();if(CLOUD.dirty||window.OnlineWorkbench.failed())throw Error('本页有保存冲突，请先保留修改并刷新，再检查备份');}const checked=await request('/api/backup/check',{backup});
   const dialog=document.createElement('dialog');dialog.className='demo-dialog';const title=document.createElement('h2');title.textContent='检查完整数据备份';const info=document.createElement('p');info.textContent='备份时间：'+(checked.exportedAt||'未记录');const list=document.createElement('p');list.textContent=Object.entries(checked.counts).map(([k,v])=>k+' '+v+' 份').join(' · ');const warning=document.createElement('p');warning.textContent='确认恢复将替换当前环境的全部业务数据。请先导出当前全部数据；服务器也会自动保留恢复前副本。检查和取消不会改动数据。';const error=document.createElement('p');error.setAttribute('role','alert');const cancel=document.createElement('button');cancel.className='btn';cancel.textContent='取消';cancel.onclick=()=>dialog.close();const save=document.createElement('button');save.className='btn';save.textContent='先导出当前全部数据';save.onclick=()=>download('/api/backup/data');const apply=document.createElement('button');apply.className='btn primary';apply.textContent='确认恢复全部数据';
   apply.onclick=async()=>{apply.disabled=true;cancel.disabled=true;error.textContent='';try{await request('/api/backup/restore',{backup,revisions:checked.revisions,confirmed:true});dialog.close();if(typeof saveTimer!=='undefined')clearTimeout(saveTimer);if(typeof CLOUD!=='undefined'){CLOUD.dirty=false;CLOUD.suspend=true;}location.reload();}catch(err){error.textContent=err.message;}finally{apply.disabled=false;cancel.disabled=false;}};
   dialog.append(title,info,list,warning,error,cancel,save,apply);dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();notice('备份检查通过。尚未恢复，当前线上数据未改动。');
  }catch(err){notice('备份未导入：'+err.message+'。当前数据未改动。');}
 };
})();
