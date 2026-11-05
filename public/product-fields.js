/* Stable sequential plan numbers, including deleted records. */
(function(root){
 const confirmations=['meetingConfirmed','proposalSubmitted','emailConfirmed'];
 function numbered(collection={}){
  const items=collection.items||[];const used=new Set(items.map(i=>i.planNo).filter(Boolean));
  let next=Math.max(1,collection.nextPlanNumber||1,...items.map(i=>/^FA-\d+$/.test(i.planNo||'')?Number(i.planNo.slice(3))+1:1));
  const assigned=new Map();for(const item of [...items].reverse())if(!item.planNo){let number;do{number='FA-'+String(next++).padStart(4,'0');}while(used.has(number));used.add(number);assigned.set(item.id,number);}
  return {...collection,nextPlanNumber:next,items:items.map(i=>({...i,planNo:i.planNo||assigned.get(i.id)}))};
 }
 const api={confirmations,numbered};root.ProductPlanFields=api;
 if(typeof module==='object')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
