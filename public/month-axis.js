(function(root){
 function current(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');}
 function days(month){if(!/^\d{4}-\d{2}$/.test(month)||+month.slice(5)<1||+month.slice(5)>12)month=current();const [y,m]=month.split('-').map(Number);return Array.from({length:new Date(y,m,0).getDate()},(_,i)=>new Date(y,m-1,i+1));}
 function shift(month,delta){const d=days(month)[0];d.setMonth(d.getMonth()+delta);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');}
 const api={current,days,shift};root.MonthAxis=api;if(typeof module==='object')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
