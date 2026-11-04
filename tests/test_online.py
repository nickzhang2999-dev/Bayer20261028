import unittest,tempfile,subprocess,os,secrets,hashlib,socket,time,json,urllib.request,urllib.error,http.cookiejar,io,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
class OnlineTests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.tmp=tempfile.TemporaryDirectory();cls.password=secrets.token_urlsafe(24);salt=secrets.token_hex(16)
  hashed=salt+':'+hashlib.pbkdf2_hmac('sha256',cls.password.encode(),bytes.fromhex(salt),310000).hex()
  with socket.socket() as sock:sock.bind(('127.0.0.1',0));cls.port=sock.getsockname()[1]
  cls.base=f'http://127.0.0.1:{cls.port}'
  cls.env={**os.environ,'APP_EDITOR_USERNAME':'acceptance-editor','APP_EDITOR_PASSWORD_HASH':hashed,'PORT':str(cls.port),'BIND':'127.0.0.1','DATA_DIR':cls.tmp.name}
  cls.start()
 @classmethod
 def start(cls):
  cls.process=subprocess.Popen(['python3',str(ROOT/'app/server.py')],env=cls.env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  for _ in range(100):
   try:
    if urllib.request.urlopen(cls.base+'/healthz').status==200:return
   except Exception:time.sleep(.03)
  raise RuntimeError('server did not start')
 @classmethod
 def tearDownClass(cls):cls.process.terminate();cls.process.wait();cls.tmp.cleanup()
 def client(self):return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
 def call(self,client,path,data=None,csrf=None,origin=True):
  headers={}
  if data is not None:headers['Content-Type']='application/json'
  if origin:headers['Origin']=self.base
  if csrf:headers['X-CSRF-Token']=csrf
  request=urllib.request.Request(self.base+path,data=json.dumps(data).encode() if data is not None else None,headers=headers)
  try:
   r=client.open(request);raw=r.read();return r.status,json.loads(raw) if r.headers.get_content_type()=='application/json' else raw
  except urllib.error.HTTPError as e:return e.code,json.loads(e.read())
 def login(self,client):self.assertEqual(self.call(client,'/api/login',{'username':'acceptance-editor','password':self.password})[0],200)
 def test_minutes_append_preserves_other_tabs_and_retries(self):
  a=self.client();b=self.client();self.login(a);self.login(b)
  _,before=self.call(a,'/api/state');_,other=self.call(b,'/api/state')
  document=other['documents']['db'];document['value']['preservation_check']='other tab content'
  self.assertEqual(self.call(b,'/api/state',{'name':'db','revision':document['revision'],'value':document['value']},other['csrf'])[0],200)
  minute={'id':'append-test','title':'上传核验','date':'2026-10-29','content':'完整正文','summary':'摘要','file':'test.md'}
  self.assertEqual(self.call(a,'/api/minutes',{'minute':minute})[0],403)
  status,result=self.call(a,'/api/minutes',{'minute':minute},before['csrf']);self.assertEqual(status,200)
  self.assertEqual(result['document']['value']['preservation_check'],'other tab content')
  self.assertEqual(self.call(a,'/api/minutes',{'minute':minute},before['csrf'])[0],200)
  duplicate={**minute,'id':'different-id'}
  self.assertEqual(self.call(a,'/api/minutes',{'minute':duplicate},before['csrf'])[0],409)
  self.assertEqual(self.call(a,'/api/minutes',{'minute':{**minute,'date':'bad'}},before['csrf'])[0],400)
  self.process.terminate();self.process.wait();type(self).start();self.login(a)
  _,saved=self.call(a,'/api/state');rows=saved['documents']['db']['value']['project_state'][0]['doc']['uploadedMinutes']
  self.assertEqual(len([m for m in rows if m['id']=='append-test']),1)
  self.assertEqual(next(m for m in rows if m['id']=='append-test')['content'],'完整正文')
 def test_minutes_edit_delete_restore_with_conflict_protection(self):
  a=self.client();self.login(a);_,state=self.call(a,'/api/state');csrf=state['csrf']
  m={'id':'lifecycle-test','title':'修改前','date':'2026-10-29','summary':'原摘要','content':'原正文','file':'lifecycle.md'}
  self.assertEqual(self.call(a,'/api/minutes',{'minute':m},csrf)[0],200)
  edited={**m,'title':'修改后','date':'2026-10-28','summary':'新摘要','content':'新正文'}
  self.assertEqual(self.call(a,'/api/minutes',{'minute':edited,'action':'update','expected':m})[0],403)
  self.assertEqual(self.call(a,'/api/minutes',{'minute':edited,'action':'update','expected':m},csrf)[0],200)
  self.assertEqual(self.call(a,'/api/minutes',{'minute':m,'action':'delete','expected':m},csrf)[0],409)
  status,result=self.call(a,'/api/minutes',{'minute':edited,'action':'delete','expected':edited},csrf);self.assertEqual(status,200)
  deleted=result['minute'];self.assertTrue(deleted['deleted']);self.assertEqual(deleted['content'],'新正文')
  self.process.terminate();self.process.wait();type(self).start();self.login(a);_,state=self.call(a,'/api/state');csrf=state['csrf']
  saved=next(m for m in state['documents']['db']['value']['project_state'][0]['doc']['uploadedMinutes'] if m['id']=='lifecycle-test')
  self.assertTrue(saved['deleted']);self.assertEqual(saved['title'],'修改后')
  status,result=self.call(a,'/api/minutes',{'minute':saved,'action':'restore','expected':saved},csrf);self.assertEqual(status,200);self.assertFalse(result['minute']['deleted'])
  self.assertEqual(result['minute']['content'],'新正文')
 def test_report_delete_restore_preserves_content_and_rejects_conflicts(self):
  a=self.client();self.login(a);_,initial=self.call(a,'/api/state');csrf=initial['csrf'];document=initial['documents']['db'];doc=document['value']['project_state'][0]['doc']
  doc.setdefault('texts',{})['2026-10-27']='日报完整草稿';doc.setdefault('archives',{})['2026-10-27']={'long':'日报定稿全文','items':[]};doc.setdefault('editing',{})['2026-10-27']=True
  doc.setdefault('weeks',{})['2026-10-19']={'long':'历史周报全文','at':'2026-10-25'}
  self.assertEqual(self.call(a,'/api/state',{'name':'db','revision':document['revision'],'value':document['value']},csrf)[0],200)
  for kind,key,fields in [('daily','2026-10-27',('texts','archives','editing')),('week','2026-10-19',('weeks',))]:
   expected={f:doc[f][key] for f in fields};payload={'kind':kind,'key':key,'action':'delete','expected':expected}
   self.assertEqual(self.call(a,'/api/reports',payload)[0],403)
   self.assertEqual(self.call(a,'/api/reports',{**payload,'expected':{}},csrf)[0],409)
   status,result=self.call(a,'/api/reports',payload,csrf);self.assertEqual(status,200);saved=result['document']['value']['project_state'][0]['doc'];trash=saved['deletedReports'][kind][key]
   self.assertEqual(trash['record'],expected)
   for f in fields:self.assertNotIn(key,saved[f])
   self.process.terminate();self.process.wait();type(self).start();self.login(a);_,fresh=self.call(a,'/api/state');csrf=fresh['csrf'];saved=fresh['documents']['db']['value']['project_state'][0]['doc'];self.assertEqual(saved['deletedReports'][kind][key],trash)
   status,result=self.call(a,'/api/reports',{'kind':kind,'key':key,'action':'restore','expected':trash},csrf);self.assertEqual(status,200)
   restored=result['document']['value']['project_state'][0]['doc']
   for f in fields:self.assertEqual(restored[f][key],expected[f])
   self.assertNotIn(key,restored['deletedReports'][kind])
 def test_backup_export_and_portable_restore_in_isolated_environment(self):
  source=self.client();self.assertEqual(self.call(source,'/api/backup/data')[0],401);self.login(source)
  _,original=self.call(source,'/api/state');status,exported=self.call(source,'/api/backup/data');self.assertEqual(status,200)
  self.assertEqual(exported['format'],'bayer-workbench-backup');self.assertEqual(set(exported['documents']),{'db','acceptance'})
  status,archive=self.call(source,'/api/backup/structure');self.assertEqual(status,200)
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder)
   with zipfile.ZipFile(io.BytesIO(archive)) as z:
    self.assertIn('app/backup.py',z.namelist());self.assertIn('start.py',z.namelist());self.assertIn('public/backup-tools.js',z.namelist())
    self.assertFalse(any('.cds/' in name or name.startswith('data/') for name in z.namelist()))
    for name in z.namelist():self.assertNotIn(self.password.encode(),z.read(name))
    z.extractall(root)
   with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
   env={**self.env,'APP_ROOT':folder,'DATA_DIR':str(root/'data'),'PORT':str(port)}
   process=subprocess.Popen(['python3',str(root/'app/server.py')],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
   source_base=self.base;self.base=f'http://127.0.0.1:{port}'
   try:
    for _ in range(100):
     try:
      if urllib.request.urlopen(self.base+'/healthz').status==200:break
     except Exception:time.sleep(.03)
    client=self.client();self.login(client);_,state=self.call(client,'/api/state');csrf=state['csrf']
    status,checked=self.call(client,'/api/backup/check',{'backup':exported},csrf);self.assertEqual(status,200)
    altered=json.loads(json.dumps(exported));altered['documents']['acceptance']['modules'].append({'id':'tampered'})
    self.assertEqual(self.call(client,'/api/backup/check',{'backup':altered},csrf)[0],400)
    self.assertEqual(self.call(client,'/api/backup/restore',{'backup':exported,'revisions':checked['revisions']},csrf)[0],400)
    self.assertEqual(self.call(client,'/api/backup/restore',{'backup':exported,'revisions':{},'confirmed':True},csrf)[0],409)
    self.assertEqual(self.call(client,'/api/backup/restore',{'backup':exported,'revisions':checked['revisions'],'confirmed':True},csrf)[0],200)
    _,restored=self.call(client,'/api/state');self.assertEqual({n:d['value'] for n,d in restored['documents'].items()},exported['documents'])
    self.assertEqual(len(list((root/'data/recovery').glob('*.json'))),1)
    process.terminate();process.wait();process=subprocess.Popen(['python3',str(root/'app/server.py')],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    for _ in range(100):
     try:
      if urllib.request.urlopen(self.base+'/healthz').status==200:break
     except Exception:time.sleep(.03)
    self.login(client);_,persisted=self.call(client,'/api/state');self.assertEqual({n:d['value'] for n,d in persisted['documents'].items()},exported['documents'])
    self.assertEqual(self.call(client,'/index.html')[0],200)
   finally:process.terminate();process.wait();self.base=source_base
  _,after=self.call(source,'/api/state');self.assertEqual(after['documents'],original['documents'])
 def test_key_information_attachments_lifecycle_and_backup(self):
  import base64,sys
  sys.path.insert(0,str(ROOT/'app'));import backup
  a=self.client();anonymous=self.client();self.login(a);_,before=self.call(a,'/api/state');csrf=before['csrf']
  record={'id':'key-test','name':'逻辑确认','link':'https://example.com/diagram','note':'完整备注','files':[{'id':'text','name':'说明.md','data':base64.b64encode('附件原文'.encode()).decode()}]}
  self.assertEqual(self.call(anonymous,'/api/key-information')[0],401)
  self.assertEqual(self.call(a,'/api/key-information',{'record':record})[0],403)
  status,result=self.call(a,'/api/key-information',{'record':record},csrf);self.assertEqual(status,200)
  saved=next(r for r in result['items'] if r['id']=='key-test');self.assertNotIn('data',saved['files'][0])
  path='/api/key-information/attachment/key-test/text'
  self.assertEqual(self.call(anonymous,path)[0],401);self.assertEqual(self.call(a,path),(200,'附件原文'.encode()))
  self.assertEqual(self.call(a,'/api/key-information',{'record':record},csrf)[0],409)
  edited={**saved,'name':'修改后的逻辑'}
  self.assertEqual(self.call(a,'/api/key-information',{'record':edited,'expectedVersion':saved['version']},csrf)[0],200)
  _,result=self.call(a,'/api/key-information');saved=next(r for r in result['items'] if r['id']=='key-test')
  for action in ('delete','restore'):
   status,result=self.call(a,'/api/key-information',{'record':saved,'action':action,'expectedVersion':saved['version']},csrf);self.assertEqual(status,200)
   saved=next(r for r in result['items'] if r['id']=='key-test');self.assertEqual(bool(saved.get('deletedAt')),action=='delete')
  self.process.terminate();self.process.wait();type(self).start();self.login(a)
  _,state=self.call(a,'/api/state');self.assertEqual(state['documents'],before['documents']);self.assertNotIn('key_information',state['documents'])
  self.assertEqual(self.call(a,path),(200,'附件原文'.encode()))
  _,exported=self.call(a,'/api/backup/data');validated=backup.validate(exported)
  original=next(r for r in validated['key_information']['items'] if r['id']=='key-test');self.assertEqual(base64.b64decode(original['files'][0]['data']),'附件原文'.encode())
  _,checked=self.call(a,'/api/backup/check',{'backup':exported},state['csrf'])
  self.assertEqual(self.call(a,'/api/backup/restore',{'backup':exported,'revisions':checked['revisions'],'confirmed':True},state['csrf'])[0],200)
  self.assertEqual(self.call(a,path),(200,'附件原文'.encode()))
 def test_project_patch_merges_unrelated_records_and_rejects_stale_edits(self):
  a=self.client();self.login(a);_,initial=self.call(a,'/api/state');csrf=initial['csrf'];document=initial['documents']['db'];doc=document['value']['project_state'][0]['doc'];doc.setdefault('texts',{})['2026-10-29']='before';doc['texts']['2026-10-30']='other'
  self.assertEqual(self.call(a,'/api/state',{'name':'db','revision':document['revision'],'value':document['value']},csrf)[0],200)
  def change(date,before,after):return {'path':['texts',date],'hadBefore':True,'before':before,'hasAfter':True,'after':after}
  other=change('2026-10-30','other','remote new');mine=change('2026-10-29','before','my new')
  self.assertEqual(self.call(a,'/api/project-state',{'changes':[mine]})[0],403)
  self.assertEqual(self.call(a,'/api/project-state',{'changes':[other]},csrf)[0],200)
  status,saved=self.call(a,'/api/project-state',{'changes':[mine]},csrf);self.assertEqual(status,200);values=saved['document']['value']['project_state'][0]['doc']['texts'];self.assertEqual(values['2026-10-30'],'remote new');self.assertEqual(values['2026-10-29'],'my new')
  self.assertEqual(self.call(a,'/api/project-state',{'changes':[mine]},csrf)[0],200)
  self.assertEqual(self.call(a,'/api/project-state',{'changes':[change('2026-10-29','before','stale')]},csrf)[0],409)
  self.assertEqual(self.call(a,'/api/project-state',{'changes':[{'path':['__proto__'],'hadBefore':False,'hasAfter':True,'after':{}}]},csrf)[0],400)
 def test_auth_shared_save_conflicts_and_restart(self):
  a=self.client();b=self.client()
  self.assertEqual(self.call(a,'/api/state')[0],401)
  self.assertEqual(self.call(a,'/api/login',{'username':'acceptance-editor','password':self.password},origin=False)[0],403)
  self.assertEqual(self.call(a,'/api/login',{'username':'acceptance-editor','password':'invalid'})[0],401)
  self.assertEqual(self.call(a,'/api/login',{'username':'editor','password':self.password})[0],401)
  self.login(a);self.login(b)
  _,initial=self.call(a,'/api/state');csrf=initial['csrf'];doc=initial['documents']['db'];doc['value']['issue_tickets']=[{'id':'TEST','title':'验证在线保存'}]
  doc['value']['project_state'][0]['doc']['uploadedMinutes']=[{'id':'meeting-test','title':'会议保存核验','date':'2026-10-26','content':'会议全文与行动项'}]
  payload={'name':'db','revision':doc['revision'],'value':doc['value']}
  self.assertEqual(self.call(a,'/api/state',payload)[0],403)
  status,result=self.call(a,'/api/state',payload,csrf);self.assertEqual(status,200)
  self.assertEqual(self.call(a,'/api/state',payload,csrf)[0],409)
  _,other=self.call(b,'/api/state');self.assertEqual(other['documents']['db']['value']['issue_tickets'][0]['title'],'验证在线保存')
  _,accept=self.call(a,'/api/state');acc=accept['documents']['acceptance'];acc['value']['modules'][0]['note']='在线验收保存验证'
  self.assertEqual(self.call(a,'/api/state',{'name':'acceptance','revision':acc['revision'],'value':acc['value']},csrf)[0],200)
  self.assertEqual(self.call(a,'/../AGENTS.md')[0],404)
  status,html=self.call(a,'/index.html');self.assertEqual(status,200)
  self.assertIn(b'workbench-history.js?v=',html);self.assertIn(b'cloud-storage.js?v=',html);self.assertIn(b'minutes-workspace.css?v=',html)
  self.process.terminate();self.process.wait();type(self).start()
  self.assertEqual(self.call(a,'/api/state')[0],401);self.login(a)
  _,persisted=self.call(a,'/api/state');self.assertEqual(persisted['documents']['db']['value']['issue_tickets'][0]['title'],'验证在线保存')
  self.assertEqual(persisted['documents']['db']['value']['project_state'][0]['doc']['uploadedMinutes'][0]['content'],'会议全文与行动项')
  self.assertEqual(persisted['documents']['acceptance']['value']['modules'][0]['note'],'在线验收保存验证')
  self.assertEqual(self.call(a,'/api/logout',{},persisted['csrf'])[0],200)
  self.assertEqual(self.call(a,'/api/state')[0],401)
if __name__=='__main__':unittest.main()
