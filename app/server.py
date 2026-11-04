"""Authenticated shared storage for the restored workbench; Python standard library only."""
import os,json,sqlite3,secrets,hashlib,hmac,time,mimetypes,datetime,re
from pathlib import Path
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from http.cookies import SimpleCookie
from urllib.parse import urlsplit,unquote
import backup,key_information,base64
from urllib.parse import quote

ROOT=Path(os.environ.get('APP_ROOT',str(Path(__file__).resolve().parent.parent)))
DATA=Path(os.environ.get('DATA_DIR',str(ROOT/'.cds/session/data')))
DATA.mkdir(parents=True,exist_ok=True)
DB=DATA/'workbench.sqlite3'
AUTH=os.environ.get('APP_EDITOR_PASSWORD_HASH','')
if not AUTH:
    raise SystemExit('APP_EDITOR_PASSWORD_HASH must be supplied through private runtime configuration')
EXPIRY=int(os.environ.get('APP_EDITOR_EXPIRES','0'))
USERNAME=os.environ.get('APP_EDITOR_USERNAME','editor')
SESSIONS={};ATTEMPTS={}

def connect():
    db=sqlite3.connect(DB,timeout=15);db.execute('PRAGMA journal_mode=WAL');return db

def initialize():
    with connect() as db:
        db.execute('CREATE TABLE IF NOT EXISTS documents (name TEXT PRIMARY KEY, revision INTEGER NOT NULL, value TEXT NOT NULL)')
        db.execute('CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, at TEXT DEFAULT CURRENT_TIMESTAMP, document TEXT, revision INTEGER, actor TEXT)')
        for name,file in [('db','db.json'),('acceptance','acceptance.json')]:
            value=json.loads((ROOT/'seed'/file).read_text())
            db.execute('INSERT OR IGNORE INTO documents VALUES (?,1,?)',(name,json.dumps(value,ensure_ascii=False)))

def password_ok(password):
    try:
        salt,wanted=AUTH.split(':');got=hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(salt),310000).hex()
        return hmac.compare_digest(got,wanted)
    except (ValueError,TypeError):return False

class Handler(BaseHTTPRequestHandler):
    server_version='BayerWorkbench'
    def log_message(self,*args):pass  # no credential, cookie, or business content in access logs
    def reply(self,status,value,content_type='application/json; charset=utf-8',headers=None):
        body=value if isinstance(value,bytes) else json.dumps(value,ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type',content_type);self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','same-origin');self.send_header('X-Frame-Options','DENY')
        for k,v in (headers or {}).items():self.send_header(k,v)
        self.end_headers();self.wfile.write(body)
    def redirect(self,path):self.reply(303,b'',headers={'Location':path})
    def session(self):
        try:
            cookie=SimpleCookie(self.headers.get('Cookie',''));token=cookie['bayer_session'].value
            s=SESSIONS.get(token)
            if s and s['expires']>time.time() and (not EXPIRY or time.time()<EXPIRY):return s
        except (KeyError,ValueError):pass
        return None
    def body(self):
        size=int(self.headers.get('Content-Length','0'))
        limit=(512 if urlsplit(self.path).path.startswith('/api/backup/') else 144 if urlsplit(self.path).path=='/api/key-information' else 4)*1024*1024
        if not 0<size<=limit:raise ValueError('请求内容为空或过大')
        return json.loads(self.rfile.read(size))
    def same_origin(self):
        origin=self.headers.get('Origin')
        if not origin:return False
        parsed=urlsplit(origin)
        # A browser cannot set Host; the reverse proxy forwards this site's host.
        host=self.headers.get('X-Forwarded-Host',self.headers.get('Host','')).split(',')[0].strip()
        return parsed.netloc==host and parsed.scheme in ('http','https')
    def do_GET(self):
        path=urlsplit(self.path).path
        if path=='/healthz':return self.reply(200,{'ok':True})
        if path=='/login':
            return self.reply(200,Path(__file__).with_name('login.html').read_bytes(),'text/html; charset=utf-8')
        session=self.session()
        if not session:
            if path.startswith('/api/'):return self.reply(401,{'error':'请先登录'})
            return self.redirect('/login')
        if path=='/api/state':
            with connect() as db:rows=db.execute("SELECT name,revision,value FROM documents WHERE name IN ('db','acceptance')").fetchall()
            return self.reply(200,{'csrf':session['csrf'],'documents':{n:{'revision':r,'value':json.loads(v)} for n,r,v in rows}})
        if path=='/api/backup/data':
            with connect() as db:rows=db.execute('SELECT name,value FROM documents').fetchall()
            data=backup.package({n:json.loads(v) for n,v in rows})
            return self.reply(200,json.dumps(data,ensure_ascii=False,indent=2).encode(),'application/json; charset=utf-8',{'Content-Disposition':'attachment; filename="bayer-all-data.json"'})
        if path=='/api/backup/structure':
            return self.reply(200,backup.structure(ROOT,Path(__file__).parent),'application/zip',{'Content-Disposition':'attachment; filename="bayer-page-structure.zip"'})
        if path=='/api/key-information' or path.startswith('/api/key-information/attachment/'):
            with connect() as db:row=db.execute("SELECT value FROM documents WHERE name='key_information'").fetchone()
            value=json.loads(row[0]) if row else {'items':[]}
            if path=='/api/key-information':return self.reply(200,key_information.metadata(value))
            parts=path.split('/')
            if len(parts)!=6:return self.reply(404,{'error':'附件不存在'})
            record=next((r for r in value['items'] if r['id']==parts[4]),None)
            attachment=next((f for f in (record or {}).get('files',[]) if f['id']==parts[5]),None)
            if not attachment:return self.reply(404,{'error':'附件不存在'})
            return self.reply(200,base64.b64decode(attachment['data']),attachment['type'],headers={'Content-Disposition':"inline; filename*=UTF-8''"+quote(attachment['name']),'Content-Security-Policy':"default-src 'none'; sandbox"})
        if path.startswith('/api/'):return self.reply(404,{'error':'未找到接口'})
        relative=unquote(path).lstrip('/') or 'index.html'
        target=(ROOT/'public'/relative).resolve()
        if not target.is_relative_to((ROOT/'public').resolve()) or not target.is_file():return self.reply(404,{'error':'未找到页面'})
        body=target.read_bytes();ctype=mimetypes.guess_type(str(target))[0] or 'application/octet-stream'
        if target.suffix=='.html':
            body=body.replace(b'<head>',b'<head><script src="/state-queue.js"></script><script src="/cloud-storage.js"></script>',1)
            text=body.decode('utf-8')
            for old,new in [('已保存到本地','已保存到在线工作台'),('数据保存在本机浏览器（localStorage）','数据保存在在线工作台'),('保存到本地','保存到在线工作台'),('本地数据已加载','在线数据已加载'),('客户版 · 本地版','客户版 · 在线版'),('当前本地数据','当前在线数据'),('本机存储','在线存储')]:text=text.replace(old,new)
            # Version local scripts and styles by their contents so older browser/CDN copies cannot survive a deployment.
            def version_asset(match):
                src=match.group(2);url=urlsplit(src)
                if url.netloc or url.scheme:return match.group(0)
                asset=(target.parent/url.path).resolve() if not url.path.startswith('/') else (ROOT/'public'/url.path.lstrip('/')).resolve()
                if not asset.is_relative_to((ROOT/'public').resolve()) or not asset.is_file():return match.group(0)
                version=hashlib.sha256(asset.read_bytes()).hexdigest()[:12]
                return match.group(1)+url.path+'?v='+version+match.group(3)
            text=re.sub(r'(\b(?:src|href)=["\'])([^"\']+\.(?:js|css)(?:\?[^"\']*)?)(["\'])',version_asset,text)
            body=text.encode('utf-8')
        self.reply(200,body,ctype+'; charset=utf-8' if ctype.startswith(('text/','application/javascript')) else ctype)
    def do_POST(self):
        path=urlsplit(self.path).path
        if not self.same_origin():return self.reply(403,{'error':'访问来源不正确'})
        try:body=self.body()
        except (ValueError,UnicodeError):return self.reply(400,{'error':'请求格式不正确'})
        if path=='/api/login':
            ip=self.client_address[0];now=time.time();attempts=[t for t in ATTEMPTS.get(ip,[]) if now-t<600];ATTEMPTS[ip]=attempts
            if len(attempts)>=8:return self.reply(429,{'error':'尝试次数过多，请稍后再试'})
            if EXPIRY and now>=EXPIRY:return self.reply(403,{'error':'验收账号已到期，请联系项目负责人'})
            if not hmac.compare_digest(str(body.get('username','')),USERNAME) or not password_ok(str(body.get('password',''))):
                attempts.append(now);return self.reply(401,{'error':'账号或密码不正确'})
            token=secrets.token_urlsafe(32);SESSIONS[token]={'csrf':secrets.token_urlsafe(24),'expires':now+8*3600}
            secure=self.headers.get('X-Forwarded-Proto')=='https' or os.environ.get('COOKIE_SECURE')=='1'
            cookie=f'bayer_session={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800'+('; Secure' if secure else '')
            return self.reply(200,{'ok':True},headers={'Set-Cookie':cookie})
        session=self.session()
        if not session:return self.reply(401,{'error':'登录已失效，请重新登录'})
        if not hmac.compare_digest(self.headers.get('X-CSRF-Token',''),session['csrf']):return self.reply(403,{'error':'请刷新页面后重试'})
        if path=='/api/logout':
            try:token=SimpleCookie(self.headers.get('Cookie',''))['bayer_session'].value;SESSIONS.pop(token,None)
            except KeyError:pass
            return self.reply(200,{'ok':True},headers={'Set-Cookie':'bayer_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'})
        if path=='/api/key-information':
            try:
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE');row=db.execute("SELECT revision,value FROM documents WHERE name='key_information'").fetchone()
                    revision,value=(row[0],json.loads(row[1])) if row else (0,{'items':[]})
                    value=key_information.change(value,body)
                    db.execute("INSERT INTO documents(name,revision,value) VALUES ('key_information',?,?) ON CONFLICT(name) DO UPDATE SET revision=excluded.revision,value=excluded.value",(revision+1,json.dumps(value,ensure_ascii=False)))
                    db.execute('INSERT INTO audit(document,revision,actor) VALUES (?,?,?)',('key_information',revision+1,USERNAME))
                return self.reply(200,key_information.metadata(value))
            except RuntimeError as e:return self.reply(409,{'error':str(e)})
            except (ValueError,TypeError,KeyError) as e:return self.reply(400,{'error':str(e)})
        if path in ('/api/backup/check','/api/backup/restore'):
            try:data=backup.validate(body.get('backup'))
            except (ValueError,TypeError,KeyError,AttributeError) as err:return self.reply(400,{'error':str(err) or '备份内容不正确'})
            if path.endswith('/check'):
                with connect() as db:revisions=dict(db.execute('SELECT name,revision FROM documents').fetchall())
                return self.reply(200,{'ok':True,'counts':backup.counts(data),'revisions':revisions,'exportedAt':body['backup'].get('exportedAt')})
            if body.get('confirmed') is not True:return self.reply(400,{'error':'请先核对备份并明确确认恢复'})
            with connect() as db:
                db.execute('BEGIN IMMEDIATE');rows=db.execute('SELECT name,revision,value FROM documents').fetchall()
                if {n:r for n,r,v in rows}!=body.get('revisions'):return self.reply(409,{'error':'线上数据刚发生变化，请重新检查并导出最新备份后再恢复'})
                recovery=DATA/'recovery';recovery.mkdir(mode=0o700,exist_ok=True)
                point=recovery/(str(time.time_ns())+'.json');point.write_bytes(backup.canonical(backup.package({n:json.loads(v) for n,r,v in rows})));point.chmod(0o600)
                for n in data:
                    r=dict((name,rev) for name,rev,raw in rows).get(n,0)
                    db.execute('INSERT INTO documents(name,revision,value) VALUES (?,?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value,revision=documents.revision+1',(n,r+1,json.dumps(data[n],ensure_ascii=False)));db.execute('INSERT INTO audit(document,revision,actor) VALUES (?,?,?)',(n,r+1,USERNAME))
            return self.reply(200,{'ok':True,'counts':backup.counts(data),'recoveryPointSaved':True})
        if path=='/api/project-state':
            changes=body.get('changes')
            if not isinstance(changes,list) or not changes or len(changes)>2000:return self.reply(400,{'error':'保存内容格式不正确'})
            with connect() as db:
                db.execute('BEGIN IMMEDIATE');revision,raw=db.execute("SELECT revision,value FROM documents WHERE name='db'").fetchone();value=json.loads(raw);doc=value['project_state'][0]['doc']
                for change in changes:
                    if not isinstance(change,dict):return self.reply(400,{'error':'修改格式不正确'})
                    path=change.get('path')
                    if not isinstance(path,list) or not 1<=len(path)<=2 or not all(isinstance(k,str) and k and k not in ('__proto__','constructor','prototype') for k in path):return self.reply(400,{'error':'修改路径不正确'})
                    if len(path)==2 and path[0] not in ('texts','archives','editing','weeks','deletedReports'):return self.reply(400,{'error':'不支持的修改路径'})
                    if not isinstance(change.get('hadBefore'),bool) or not isinstance(change.get('hasAfter'),bool):return self.reply(400,{'error':'修改版本信息不正确'})
                    parent=doc if len(path)==1 else doc.get(path[0],{})
                    if not isinstance(parent,dict):return self.reply(409,{'error':'记录结构已变化，请保留内容后刷新'})
                    present=path[-1] in parent;current=parent.get(path[-1]);matches=present==change['hadBefore'] and (not present or current==change.get('before'));already=present==change['hasAfter'] and (not present or current==change.get('after'))
                    if not matches and not already and path[0] not in ('view','date','tab','wkStart'):return self.reply(409,{'error':'这条记录已在其他页面修改。未保存内容已保留，请核对后再保存。'})
                for change in changes:
                    path=change['path'];parent=doc if len(path)==1 else doc.setdefault(path[0],{})
                    if change['hasAfter']:parent[path[-1]]=change.get('after')
                    else:parent.pop(path[-1],None)
                db.execute("UPDATE documents SET value=?,revision=revision+1 WHERE name='db'",(json.dumps(value,ensure_ascii=False),));db.execute('INSERT INTO audit(document,revision,actor) VALUES (?,?,?)',('db',revision+1,USERNAME))
            return self.reply(200,{'ok':True,'document':{'revision':revision+1,'value':value}})
        if path=='/api/minutes':
            minute=body.get('minute');action=body.get('action','create')
            if action not in ('create','update','delete','restore'):return self.reply(400,{'error':'不支持的会议操作'})
            if not isinstance(minute,dict) or not all(isinstance(minute.get(k),str) and minute[k].strip() for k in ('id','title','date','content','file')):
                return self.reply(400,{'error':'请补全会议标题、日期和正文'})
            try:datetime.date.fromisoformat(minute['date'])
            except ValueError:return self.reply(400,{'error':'会议日期不正确'})
            if len(minute['title'])>120 or len(minute['content'].encode())>2*1024*1024 or not isinstance(minute.get('summary',''),str):
                return self.reply(400,{'error':'标题或正文过长，或摘要格式不正确'})
            incoming={k:minute.get(k,'') for k in ('id','title','date','content','summary','file')}
            if minute.get('deleted') is True:incoming['deleted']=True
            with connect() as db:
                db.execute('BEGIN IMMEDIATE')
                revision,raw=db.execute("SELECT revision,value FROM documents WHERE name='db'").fetchone()
                value=json.loads(raw);doc=value['project_state'][0]['doc'];minutes=doc.setdefault('uploadedMinutes',[])
                same=next((m for m in minutes if m['id']==incoming['id']),None)
                if action=='create' and same:
                    if same!=incoming:return self.reply(409,{'error':'该记录已存在，请刷新列表后编辑'})
                    return self.reply(200,{'ok':True,'minute':same,'minutes':minutes,'document':{'revision':revision,'value':value}})
                if action!='create':
                    if not same:return self.reply(404,{'error':'记录不存在，请刷新列表'})
                    if same!=body.get('expected'):return self.reply(409,{'error':'这份纪要已在其他页面修改，请保留当前内容，刷新列表后重试'})
                    if action in ('delete','restore'):
                        incoming={**same,'deleted':action=='delete'}
                    elif same.get('deleted'):return self.reply(409,{'error':'请先恢复纪要，再进行编辑'})
                if not incoming.get('deleted') and any(m['id']!=incoming['id'] and not m.get('deleted') and m['title']==incoming['title'] and m['date']==incoming['date'] for m in minutes):
                    return self.reply(409,{'error':'已有同名同日纪要，请核对标题和日期，避免重复'})
                if same:minutes[minutes.index(same)]=incoming
                else:minutes.append(incoming)
                db.execute("UPDATE documents SET value=?,revision=revision+1 WHERE name='db'",(json.dumps(value,ensure_ascii=False),))
                db.execute('INSERT INTO audit(document,revision,actor) VALUES (?,?,?)',('db',revision+1,USERNAME))
            return self.reply(200,{'ok':True,'minute':incoming,'minutes':minutes,'document':{'revision':revision+1,'value':value}})
        if path=='/api/reports':
            kind=body.get('kind');key=body.get('key');action=body.get('action')
            if kind not in ('daily','week') or action not in ('delete','restore') or not isinstance(key,str):return self.reply(400,{'error':'报表操作格式不正确'})
            try:datetime.date.fromisoformat(key)
            except ValueError:return self.reply(400,{'error':'报表日期不正确'})
            fields=('texts','archives','editing') if kind=='daily' else ('weeks',)
            with connect() as db:
                db.execute('BEGIN IMMEDIATE')
                revision,raw=db.execute("SELECT revision,value FROM documents WHERE name='db'").fetchone();value=json.loads(raw);doc=value['project_state'][0]['doc']
                trash=doc.setdefault('deletedReports',{}).setdefault(kind,{})
                active={f:doc.get(f,{}).get(key) for f in fields}
                if action=='delete':
                    if not any(active.values()):return self.reply(404,{'error':'该报表没有已保存的记录'})
                    if active!=body.get('expected'):return self.reply(409,{'error':'该报表已在其他页面修改，请刷新后再删除'})
                    if key in trash:return self.reply(409,{'error':'同一日期已有已删除记录，请先恢复并处理，避免覆盖历史内容'})
                    trash[key]={'record':active,'at':datetime.datetime.now(datetime.timezone.utc).isoformat()}
                    for f in fields:doc.setdefault(f,{}).pop(key,None)
                else:
                    saved=trash.get(key)
                    if not saved:return self.reply(404,{'error':'未找到已删除记录'})
                    if saved!=body.get('expected'):return self.reply(409,{'error':'已删除记录发生变化，请刷新后重试'})
                    if any(active.values()):return self.reply(409,{'error':'该日期已有新记录，不能覆盖。请先保留新内容，再处理恢复'})
                    for f,v in saved['record'].items():
                        if v is not None:doc.setdefault(f,{})[key]=v
                    del trash[key]
                db.execute("UPDATE documents SET value=?,revision=revision+1 WHERE name='db'",(json.dumps(value,ensure_ascii=False),))
                db.execute('INSERT INTO audit(document,revision,actor) VALUES (?,?,?)',('db',revision+1,USERNAME))
            return self.reply(200,{'ok':True,'document':{'revision':revision+1,'value':value}})
        if path!='/api/state':return self.reply(404,{'error':'未找到接口'})
        name=body.get('name');value=body.get('value');revision=body.get('revision')
        if name not in ('db','acceptance') or not isinstance(value,dict) or not isinstance(revision,int):return self.reply(400,{'error':'保存格式不正确'})
        if name=='db' and not all(isinstance(value.get(k),list) for k in ('project_state','client_reports')):return self.reply(400,{'error':'项目数据格式不正确'})
        if name=='acceptance' and not isinstance(value.get('modules'),list):return self.reply(400,{'error':'验收数据格式不正确'})
        with connect() as db:
            cur=db.execute('UPDATE documents SET value=?,revision=revision+1 WHERE name=? AND revision=?',(json.dumps(value,ensure_ascii=False),name,revision))
            if cur.rowcount!=1:return self.reply(409,{'error':'另一页面已保存新内容。请先导出本页备份，再刷新页面后继续，避免覆盖他人修改。'})
            db.execute('INSERT INTO audit(document,revision,actor) VALUES (?,?,?)',(name,revision+1,USERNAME))
        self.reply(200,{'ok':True,'revision':revision+1})

if __name__=='__main__':
    initialize();print('Workbench server ready',flush=True)
    ThreadingHTTPServer((os.environ.get('BIND','0.0.0.0'),int(os.environ.get('PORT','8080'))),Handler).serve_forever()
