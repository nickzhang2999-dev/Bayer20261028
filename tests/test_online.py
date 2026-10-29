import unittest,tempfile,subprocess,os,secrets,hashlib,socket,time,json,urllib.request,urllib.error,http.cookiejar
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
