const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {TapdLinks}=require('../public/tapd-links.js');
test('TAPD URLs accept complete HTTP links and blank clearing, reject unsafe URLs',()=>{
 assert.equal(TapdLinks.normalize(' https://www.tapd.cn/123/prong/stories/view/456?q=a&b=2 '),'https://www.tapd.cn/123/prong/stories/view/456?q=a&b=2');
 assert.equal(TapdLinks.normalize('  '),'');
 for(const value of ['javascript:alert(1)','data:text/html,x','//tapd.cn/a','https://user:pass@tapd.cn/','https://','https://tapd.cn/a b'])assert.throws(()=>TapdLinks.normalize(value));
});
test('link edits preserve clause fields and unknown fields',()=>{
 const node={label:'original',quote:{scope:'scope'},delivery:{status:'yellow',reason:'reason'}};
 const previous={label:'edited',scope:'new scope',status:'green',reason:'done',module:'m',custom:'keep'};
 const result=TapdLinks.withLink(node,previous,'https://www.tapd.cn/123');
 assert.deepEqual(result,{...previous,tapdUrl:'https://www.tapd.cn/123'});
 assert.equal(TapdLinks.withLink(node,result,'').tapdUrl,'');
 assert.equal(previous.tapdUrl,undefined);
});
function harness(serverEdit,expected,failFirst=false){
 const html=fs.readFileSync('public/acceptance.html','utf8');
 const start=html.indexOf('async function savePoEdit('),end=html.indexOf("const demoKey",start);
 let revision=2,posts=0;const unrelated={content:'keep'},acceptance={modules:[{id:'existing'}],poClueEdits:{other:unrelated}};
 if(serverEdit!==undefined)acceptance.poClueEdits.row=serverEdit;
 const context={poReadOnly:false,poSaving:false,fetchPoState:async()=>({csrf:'csrf',documents:{acceptance:{revision,value:structuredClone(acceptance)}}}),fetch:async(url,options)=>{
  posts++;const body=JSON.parse(options.body);assert.equal(options.headers['X-CSRF-Token'],'csrf');
  if(failFirst&&posts===1){acceptance.poClueEdits.concurrent={label:'other user'};revision++;return {ok:false,status:409}}
  assert.equal(body.revision,revision);Object.assign(acceptance,body.value);revision++;return {ok:true,status:200};
 }};
 vm.createContext(context);vm.runInContext(html.slice(start,end),context);
 return {run:()=>context.savePoEdit('row',expected,{label:'updated',tapdUrl:'https://www.tapd.cn/123'}),acceptance,posts:()=>posts};
}
test('shared save retries revision conflict and retains other records',async()=>{const h=harness(undefined,undefined,true);await h.run();assert.equal(h.posts(),2);assert.equal(h.acceptance.poClueEdits.concurrent.label,'other user');assert.equal(h.acceptance.poClueEdits.other.content,'keep');assert.equal(h.acceptance.modules[0].id,'existing')});
test('same-clause conflict rejects without overwriting',async()=>{const h=harness({tapdUrl:'https://www.tapd.cn/new'},{tapdUrl:'https://www.tapd.cn/old'});await assert.rejects(h.run(),/另一页更新/);assert.equal(h.posts(),0)});
test('legacy URL migrates without losing record fields',()=>{
 const node={label:'old',delivery:{status:'yellow'}};
 const old={tapdUrl:'https://www.tapd.cn/old',scope:'keep',custom:{a:1}};
 assert.deepEqual(TapdLinks.read(old),[old.tapdUrl]);
 const next=TapdLinks.withLinks(node,old,[...TapdLinks.read(old),'https://www.tapd.cn/new']);
 assert.deepEqual(next.tapdUrls,[old.tapdUrl,'https://www.tapd.cn/new']);
 assert.equal(next.tapdUrl,undefined);assert.equal(next.scope,'keep');assert.deepEqual(next.custom,{a:1});
 assert.equal(old.tapdUrl,'https://www.tapd.cn/old');
});
test('empty array overrides legacy URL and clear never resurrects it',()=>{
 assert.deepEqual(TapdLinks.read({tapdUrls:[],tapdUrl:'https://www.tapd.cn/old'}),[]);
 const node={label:'old',delivery:{status:'yellow'}};
 const result=TapdLinks.withLinks(node,{tapdUrl:'https://www.tapd.cn/old'},['',' ']);
 assert.deepEqual(TapdLinks.read(result),[]);assert.equal(result.tapdUrl,undefined);
});
test('multiple links validate atomically, retain order and edit/delete fields',()=>{
 const node={label:'old',delivery:{status:'yellow'}};
 const previous={tapdUrls:['https://www.tapd.cn/a','https://www.tapd.cn/b'],deleted:false};
 assert.throws(()=>TapdLinks.withLinks(node,previous,['https://www.tapd.cn/a','javascript:alert(1)']));
 assert.equal(previous.tapdUrls.length,2);
 const next=TapdLinks.withLinks(node,previous,[previous.tapdUrls[1]]);
 assert.deepEqual(TapdLinks.read({...next,label:'edited'}),[previous.tapdUrls[1]]);
 assert.deepEqual(TapdLinks.read({...next,deleted:true}),[previous.tapdUrls[1]]);
});
