"""Protected information records and portable attachments; no filesystem paths from clients."""
import base64,datetime,re
from urllib.parse import urlsplit

def metadata(value):
    return {'items':[{**r,'files':[{k:v for k,v in f.items() if k!='data'}|{'recordId':r['id']} for f in r.get('files',[])]} for r in value.get('items',[])]}

def valid_id(value):
    return isinstance(value,str) and re.fullmatch(r'[a-zA-Z0-9_-]{1,100}',value)

def change(value,body):
    incoming=body.get('record');action=body.get('action','save')
    if not isinstance(incoming,dict) or not valid_id(incoming.get('id')):raise ValueError('记录编号不正确')
    old=next((r for r in value.get('items',[]) if r['id']==incoming['id']),None)
    if (old or {}).get('version')!=body.get('expectedVersion'):raise RuntimeError('这条信息已被其他页面修改，请保留当前内容并刷新核对。')
    now=datetime.datetime.now(datetime.timezone.utc).isoformat()
    if action in ('delete','restore'):
        if old is None:raise ValueError('记录不存在')
        record={**old}
        if action=='delete':record['deletedAt']=now
        else:record.pop('deletedAt',None)
    elif action=='save':
        if old and old.get('deletedAt'):raise ValueError('请先恢复该记录再编辑')
        name=incoming.get('name','');link=incoming.get('link','');note=incoming.get('note','')
        if not isinstance(name,str) or not name.strip() or len(name)>200:raise ValueError('名称需为 1–200 字')
        if not isinstance(note,str) or len(note)>10000 or not isinstance(link,str) or len(link)>4000:raise ValueError('链接或备注过长')
        if link:
            u=urlsplit(link)
            if u.scheme not in ('http','https') or not u.netloc or u.username or u.password:raise ValueError('链接格式不正确')
        files=incoming.get('files',[])
        if not isinstance(files,list) or len(files)>10:raise ValueError('每条最多 10 个附件')
        previous={f['id']:f for f in (old or {}).get('files',[])};attachments=[];seen=set()
        for f in files:
            if not isinstance(f,dict) or not valid_id(f.get('id')) or f['id'] in seen:raise ValueError('附件编号不正确或重复')
            seen.add(f['id'])
            if 'data' not in f:
                if f['id'] not in previous:raise ValueError('原附件不存在，请重新选择文件')
                attachments.append(previous[f['id']]);continue
            filename=f.get('name','')
            if not isinstance(filename,str) or not 0<len(filename)<=240 or '/' in filename or '\\' in filename or any(ord(c)<32 for c in filename):raise ValueError('附件名称不正确')
            if not re.search(r'\.(png|jpe?g|webp|gif|pdf|docx?|xlsx?|txt|md|pptx?)$',filename,re.I):raise ValueError('不支持此附件格式')
            try:data=base64.b64decode(f['data'],validate=True)
            except (ValueError,TypeError):raise ValueError('附件内容不完整')
            if len(data)>10*1024*1024:raise ValueError('单个附件不能超过 10 MB')
            mime='application/octet-stream'
            if filename.lower().endswith('.png') and data.startswith(b'\x89PNG\r\n\x1a\n'):mime='image/png'
            elif filename.lower().endswith(('.jpg','.jpeg')) and data.startswith(b'\xff\xd8\xff'):mime='image/jpeg'
            elif filename.lower().endswith('.gif') and data.startswith((b'GIF87a',b'GIF89a')):mime='image/gif'
            elif filename.lower().endswith('.webp') and data[:4]==b'RIFF' and data[8:12]==b'WEBP':mime='image/webp'
            attachments.append({'id':f['id'],'name':filename,'type':mime,'size':len(data),'data':f['data']})
        record={'id':incoming['id'],'name':name.strip(),'link':link,'note':note,'files':attachments,'createdAt':(old or {}).get('createdAt',now)}
    else:raise ValueError('操作不正确')
    record['updatedAt']=now;record['version']=(old or {}).get('version',0)+1
    return {'items':[record if r['id']==record['id'] else r for r in value.get('items',[])] if old else [record,*value.get('items',[])]}
