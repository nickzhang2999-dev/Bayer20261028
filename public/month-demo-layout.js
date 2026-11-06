document.addEventListener('DOMContentLoaded',()=>{
 const card=id=>document.getElementById(id)?.closest('.card');
 if(document.getElementById('view-daily')){
  const old=document.querySelector('#view-daily > .grid'),root=document.createElement('div');root.className='monthly-daily';
  const make=(cls,children)=>{const node=document.createElement('div');node.className=cls;children.filter(Boolean).forEach(c=>node.append(c));return node;};
  root.append(make('daily-main-row',[make('daily-write',[card('input'),card('sealBtn')]),make('daily-review',[card('preview'),card('msList')])]));
  const activities=card('actBody');activities.classList.add('activity-full-card');root.append(activities);root.append(card('hist'));root.append(card('gantt'));old.replaceWith(root);new ResizeObserver(()=>{if(typeof resizeActivityNotes==='function')resizeActivityNotes();}).observe(activities);
  card('gantt').classList.add('daily-month-card');card('gantt').querySelector('.num').textContent='6';activities.querySelector('.num').textContent='5';
  [['input','1'],['sealBtn','2'],['preview','3'],['msList','4']].forEach(([id,n])=>{const tag=card(id).querySelector('.num');if(tag)tag.textContent=n;});
 }
 const table=document.querySelector('.product-table');if(table){const observer=new ResizeObserver(()=>{table.style.setProperty('--number-column-width',table.rows[0].cells[0].getBoundingClientRect().width+'px');});observer.observe(table);}
});
