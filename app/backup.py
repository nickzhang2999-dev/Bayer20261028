"""Portable authenticated backups. Runtime credentials are never exported."""
import copy,datetime,hashlib,io,json,zipfile,re
import key_information
from pathlib import Path
FORMAT='bayer-workbench-backup'
def canonical(value):return json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
def clean(value):
    if isinstance(value,dict):return {k:clean(v) for k,v in value.items() if k not in ('clientPass','APP_EDITOR_PASSWORD_HASH','APP_EDITOR_USERNAME','APP_EDITOR_EXPIRES')}
    if isinstance(value,list):return [clean(v) for v in value]
    return value
def package(documents):
    data=clean(documents)
    return {'format':FORMAT,'version':1,'exportedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'documents':data,'sha256':hashlib.sha256(canonical(data)).hexdigest()}
def validate(backup):
    if not isinstance(backup,dict) or backup.get('format')!=FORMAT or backup.get('version')!=1:raise ValueError('请选择本系统导出的完整数据备份（版本 1）')
    data=backup.get('documents')
    if not isinstance(data,dict) or not {'db','acceptance'}<=set(data) or not set(data)<={'db','acceptance','key_information'}:raise ValueError('备份缺少工作台或功能验收数据')
    if hashlib.sha256(canonical(data)).hexdigest()!=backup.get('sha256'):raise ValueError('备份校验失败，文件可能不完整或已被改动')
    db=data['db'];acc=data['acceptance']
    if not isinstance(db,dict) or not isinstance(db.get('project_state'),list) or len(db['project_state'])!=1 or not isinstance(db['project_state'][0].get('doc'),dict) or not isinstance(db.get('client_reports'),list):raise ValueError('工作台数据结构不正确')
    doc=db['project_state'][0]['doc']
    for field in ('texts','archives','editing','weeks'):
        if not isinstance(doc.get(field,{}),dict):raise ValueError('日报或周报记录格式不正确')
    if not isinstance(doc.get('uploadedMinutes',[]),list) or not isinstance(doc.get('deletedReports',{}),dict):raise ValueError('会议或已删除记录格式不正确')
    if not isinstance(acc,dict) or not isinstance(acc.get('modules'),list):raise ValueError('功能验收数据结构不正确')
    if 'key_information' in data:
        info=data['key_information']
        if not isinstance(info,dict) or not isinstance(info.get('items'),list):raise ValueError('关键信息记录格式不正确')
        seen=set()
        for record in info['items']:
            if not isinstance(record,dict) or not key_information.valid_id(record.get('id')) or record['id'] in seen:raise ValueError('关键信息编号不正确或重复')
            seen.add(record['id'])
            if not isinstance(record.get('version'),int) or record['version']<1:raise ValueError('关键信息版本不正确')
            for field in ('createdAt','updatedAt'):
                if not isinstance(record.get(field),str):raise ValueError('关键信息时间不正确')
                datetime.datetime.fromisoformat(record[field])
            checked=key_information.change({'items':[]},{'record':record})['items'][0]
            record['files']=checked['files']
    return clean(copy.deepcopy(data))
def counts(data):
    db=data['db'];doc=db['project_state'][0]['doc']
    return {'日报':len(set(doc.get('texts',{}))|set(doc.get('archives',{}))),'周报':len(doc.get('weeks',{})),'会议纪要':len([m for m in doc.get('uploadedMinutes',[]) if not m.get('deleted')]),'客户周报':len(db.get('client_reports',[])),'验收模块':len(data['acceptance'].get('modules',[])),'关键信息':len(data.get('key_information',{}).get('items',[])),'关键信息附件':sum(len(r.get('files',[])) for r in data.get('key_information',{}).get('items',[])),'问题记录':len(db.get('issue_tickets',[])),'已删除记录':sum(len(v) for v in doc.get('deletedReports',{}).values())+len([m for m in doc.get('uploadedMinutes',[]) if m.get('deleted')])}
def structure(root,app):
    files={}
    for path in (root/'public').rglob('*'):
        if path.is_file() and not path.is_symlink():
            body=path.read_bytes()
            if path.suffix in ('.html','.js'):
                text=body.decode('utf-8');text=re.sub(r"((?:[\"']?clientPass[\"']?)\s*:\s*)(?:\"(?:\\.|[^\"\\])*\"|'(?:\\.|[^'\\])*')",r'\1""',text);body=text.encode()
            if path.name=='restore-data.js':body=b'/* Restore business data from the separately exported JSON backup. */'
            files[str(path.relative_to(root))]=body
    for name in ('server.py','login.html','backup.py','key_information.py'):files['app/'+name]=(app/name).read_bytes()
    files['seed/db.json']=canonical({'project_state':[{'id':1,'doc':{}}],'client_reports':[]})
    files['seed/acceptance.json']=canonical({'modules':[]})
    files['start.py']=START.encode()
    files['README-恢复说明.md']=('''# 拜耳工作台结构备份与恢复\n\n此压缩包包含页面、样式、运行程序和空白数据模板，不包含线上数据库、账号密码、会话或部署凭据。请另行保存“全部数据 JSON”备份。页面代码可能包含原始模板内容，请妥善私密保管。\n\n1. 在装有 Python 3.10 或更新版本的电脑或服务器解压。无需安装第三方依赖。\n2. 在解压目录运行 `python3 start.py`，按提示设置本次恢复环境自己的账号和密码。默认仅本机可访问。\n3. 打开程序显示的本机地址，登录后进入“后台设置 → 备份与恢复”。\n4. 选择完整数据 JSON，检查记录数量；先导出目标环境当前数据，再点“确认恢复全部数据”。\n5. 重新登录或刷新后验证日报、周报、会议、客户记录和功能验收。\n\n服务器部署应由运维配置 HTTPS 和访问控制，再对外提供访问。不要将业务数据、密码或整个备份上传到公开仓库。\n数据保存在解压目录的 data/workbench.sqlite3；整个 data 目录也应妥善备份。\n''').encode()
    files['manifest.json']=canonical({'format':'bayer-workbench-structure','version':1,'files':{k:hashlib.sha256(v).hexdigest() for k,v in files.items()}})
    output=io.BytesIO()
    with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED) as archive:
        for name,body in files.items():archive.writestr(name,body)
    return output.getvalue()
START='''import argparse,getpass,hashlib,os,secrets,subprocess,sys
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--port',type=int,default=8790);args=p.parse_args()
root=Path(__file__).resolve().parent
username=input('设置恢复环境账号：').strip()
password=getpass.getpass('设置恢复环境密码（输入不显示）：')
if not username or not password:raise SystemExit('账号和密码不能为空')
salt=secrets.token_hex(16);hashed=salt+':'+hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(salt),310000).hex()
env={**os.environ,'APP_ROOT':str(root),'DATA_DIR':str(root/'data'),'APP_EDITOR_USERNAME':username,'APP_EDITOR_PASSWORD_HASH':hashed,'APP_EDITOR_EXPIRES':'0','COOKIE_SECURE':'0','BIND':'127.0.0.1','PORT':str(args.port)}
print('恢复环境访问地址：http://127.0.0.1:'+str(args.port)+'/index.html#admin',flush=True)
subprocess.run([sys.executable,str(root/'app/server.py')],env=env,check=True)
'''
