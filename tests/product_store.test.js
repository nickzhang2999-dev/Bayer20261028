const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('public/product-online.js','utf8');
function fixture(initialItems){
  let revision=1,value={modules:[{id:'legacy'}],catalogs:{v2:{items:[{id:'feature',owner:'existing'}]}}},fail=false,conflict=false;
  if(initialItems)value.productAcceptance={items:initialItems,metadata:'retained'};
  const reply=(status,data)=>({ok:status<400,status,json:async()=>structuredClone(data)});
  const fetch=async(path,options={})=>{
    assert.equal(path,'/api/state');
    if(options.method!=='POST')return reply(200,{csrf:'test-csrf',documents:{acceptance:{revision,value}}});
    if(fail){fail=false;throw Error('offline');}
    assert.equal(options.headers['X-CSRF-Token'],'test-csrf');
    const body=JSON.parse(options.body);assert.equal(body.name,'acceptance');
    if(conflict){conflict=false;value={...value,concurrent:'preserved'};revision++;}
    if(body.revision!==revision)return reply(409,{error:'conflict'});
    value=body.value;revision++;return reply(200,{revision});
  };
  const tab=()=>{const ctx=vm.createContext({window:{},fetch,structuredClone});vm.runInContext(fs.readFileSync('public/product-fields.js','utf8'),ctx);vm.runInContext(source,ctx);return ctx.window.ProductPersistence;};
  return {tab,snapshot:()=>structuredClone(value),offline:()=>{fail=true;},conflict:()=>{conflict=true;}};
}
const record=(id,name=id)=>({id,name,activity:'activity',status:'新增需求',link:'',updatedAt:'2026-11-02T00:00:00Z'});
test('new products preserve feature acceptance and unrelated document fields',async()=>{
  const f=fixture(),p=f.tab();await p.ready;await p.save('p1',record('p1'),undefined);
  const v=f.snapshot();assert.deepEqual(v.modules,[{id:'legacy'}]);assert.equal(v.catalogs.v2.items[0].owner,'existing');assert.equal(v.productAcceptance.items[0].id,'p1');
});
test('separate products merge across tabs and document revision conflicts retry',async()=>{
  const f=fixture(),a=f.tab(),b=f.tab();await Promise.all([a.ready,b.ready]);
  await a.save('p1',record('p1'),undefined);f.conflict();await b.save('p2',record('p2'),undefined);
  assert.deepEqual(f.snapshot().productAcceptance.items.map(i=>i.id).sort(),['p1','p2']);assert.equal(f.snapshot().concurrent,'preserved');
});
test('stale edit and deletion cannot overwrite a newer product',async()=>{
  const f=fixture(),a=f.tab();await a.ready;const original=record('p1');await a.save('p1',original,undefined);
  const b=f.tab();await b.ready;await a.save('p1',{...original,name:'new'},original);
  await assert.rejects(b.save('p1',{...original,deletedAt:'now'},original),/其他页面修改/);
  assert.equal(f.snapshot().productAcceptance.items[0].name,'new');assert.equal(f.snapshot().productAcceptance.items[0].deletedAt,undefined);
});
test('failed saves can retry, soft delete and restore retain product content',async()=>{
  const f=fixture(),a=f.tab();await a.ready;const original=record('p1');f.offline();await assert.rejects(a.save('p1',original,undefined),/offline/);
  await a.save('p1',original,undefined);const removed={...original,deletedAt:'now'};await a.save('p1',removed,original);await a.save('p1',original,removed);
  assert.equal(f.snapshot().productAcceptance.items.length,1);assert.equal(f.snapshot().productAcceptance.items[0].deletedAt,undefined);
});

test('product manager persists and stale assignments cannot overwrite a newer owner',async()=>{
 const f=fixture(),a=f.tab();await a.ready;const original=record('p1');await a.save('p1',original,undefined);
 const b=f.tab();await b.ready;const assigned={...original,productManager:'经理甲'};await a.save('p1',assigned,original);
 await assert.rejects(b.save('p1',{...original,productManager:'经理乙'},original),/其他页面修改/);
 assert.equal(f.snapshot().productAcceptance.items[0].productManager,'经理甲');
 assert.deepEqual(f.snapshot().modules,[{id:'legacy'}]);
});

test('numbering backfills legacy plans without altering content and never reuses trash numbers',()=>{
 const {numbered}=require('../public/product-fields.js');const old={id:'old',name:'原方案',productManager:'甲',unknown:'保留'};
 const migrated=numbered({items:[{id:'deleted',planNo:'FA-0007',deletedAt:'now'},old]});
 assert.deepEqual(migrated.items[1],{...old,planNo:'FA-0008'});
 const next=numbered({...migrated,items:[{id:'new'},...migrated.items]});assert.equal(next.items[0].planNo,'FA-0009');assert.equal(next.items[2].planNo,'FA-0008');
});
test('confirmation edits persist and stale tabs cannot overwrite confirmations',async()=>{
 const f=fixture(),a=f.tab();await a.ready;await a.save('p1',record('p1'),undefined);const old=f.snapshot().productAcceptance.items[0];
 const b=f.tab();await b.ready;await a.save('p1',{...old,meetingConfirmed:'是',proposalSubmitted:'是',emailConfirmed:'否'},old);
 await assert.rejects(b.save('p1',{...old,name:'过期'},old),/其他页面修改/);
 const saved=f.snapshot().productAcceptance.items[0];assert.equal(saved.meetingConfirmed,'是');assert.equal(saved.planNo,old.planNo);
});

test('parallel legacy numbering preserves all original fields and collection metadata',async()=>{
 const originals=[{...record('a'),unknown:'original'},record('b')];const f=fixture(originals),a=f.tab(),b=f.tab();await Promise.all([a.ready,b.ready]);
 const data=f.snapshot();assert.equal(data.productAcceptance.metadata,'retained');const rows=data.productAcceptance.items;
 assert.equal(new Set(rows.map(i=>i.planNo)).size,2);
 for(const old of originals){const saved={...rows.find(r=>r.id===old.id)};delete saved.planNo;assert.deepEqual(saved,old);}
});
