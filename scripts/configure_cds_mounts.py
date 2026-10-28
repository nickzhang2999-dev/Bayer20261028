"""Repair the legacy CDS compose importer using its supported profile update API.

No credentials are read directly or printed; authentication stays in cdscli.
Only this delivery branch is supported because the legacy profile is project-wide.
"""
import importlib.util,json,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
PROJECT='1dfb57daee7e'
BRANCH='bayer-workbench-codex-cds-online-delivery'
PROFILE='web-bayer-workbench'

def main():
    spec=importlib.util.spec_from_file_location('cdscli',ROOT/'.agents/skills/cds/cli/cdscli.py')
    cli=importlib.util.module_from_spec(spec);spec.loader.exec_module(cli);cli._load_local_credentials()
    branches=cli._call('GET','/api/branches?project='+PROJECT)['branches']
    if any(b.get('projectId')!=PROJECT for b in branches):raise SystemExit('Unexpected project identity')
    if len(branches)!=1 or branches[0]['id']!=BRANCH:raise SystemExit('Requires a separate profile before deploying additional branches')
    branch=cli._call('GET','/api/branches/'+BRANCH)['branch']
    if branch.get('projectId')!=PROJECT:raise SystemExit('Unexpected project identity')
    source=branch['worktreePath']
    expected='/root/inernoro/prd_agent/.cds-worktrees/'+PROJECT+'/'+BRANCH
    if source!=expected:raise SystemExit('Source checkout identity changed; inspect before updating')
    profile=cli._find_build_profile(PROFILE,PROJECT)
    if profile.get('projectId')!=PROJECT or profile.get('prebuiltImage') is not True:raise SystemExit('Unexpected profile identity or runtime')
    mounts=[{'hostPath':'bayer-workbench-1dfb57daee7e-online-data','containerPath':'/data'}]
    mounts += [{'hostPath':source+'/'+name,'containerPath':'/site/'+name,'kind':'bind','readOnly':True} for name in ('public','seed')]
    if profile.get('cacheMounts')!=mounts:
        cli._call('PUT','/api/build-profiles/'+PROFILE,body={'projectId':PROJECT,'cacheMounts':mounts})
    actual=cli._find_build_profile(PROFILE,PROJECT)
    if actual.get('projectId')!=PROJECT or actual.get('cacheMounts')!=mounts:raise SystemExit('Runtime mount verification failed')
    print(json.dumps({'ok':True,'projectId':PROJECT,'branchId':BRANCH,'mounted':['public','seed'],'data':'retained separate volume'}))
if __name__=='__main__':main()
