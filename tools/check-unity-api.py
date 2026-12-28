"""Compile actual LOTV C# sources against the installed Unity editor's references.
This is a Roslyn API/type-check, not Unity import, Play Mode or Android build.
Usage: python3 tools/check-unity-api.py <Unity Editor directory>
"""
import json,pathlib,subprocess,sys,tempfile
root=pathlib.Path(__file__).resolve().parents[1]
u=pathlib.Path(sys.argv[1]).resolve()/'Data'
assert json.loads((u/'Resources/PackageManager/BuiltInPackages/com.unity.render-pipelines.universal/package.json').read_text())['version']=='17.3.0'
assert json.loads((u/'Resources/PackageManager/BuiltInPackages/com.unity.ugui/package.json').read_text())['version']=='2.0.0'
templates=u/'Resources/PackageManager/ProjectTemplates/libcache'
cache=next(p/'ScriptAssemblies' for p in sorted(templates.glob('com.unity.template.3d-cross-platform-*')) if (p/'ScriptAssemblies/Unity.RenderPipelines.Universal.Runtime.dll').exists())
refs=list((u/'MonoBleedingEdge/lib/mono/4.8-api').glob('*.dll'))+list((u/'MonoBleedingEdge/lib/mono/4.8-api/Facades').glob('*.dll'))+list((u/'Managed/UnityEngine').glob('*.dll'))
refs += [cache/x for x in ['UnityEngine.UI.dll','Unity.RenderPipelines.Core.Runtime.dll','Unity.RenderPipelines.Core.Runtime.Shared.dll','Unity.RenderPipelines.Universal.Runtime.dll','Unity.RenderPipelines.Universal.Config.Runtime.dll']]
assert refs and all(p.exists() for p in refs)
runtime=list((root/'unity/Assets/Scripts').rglob('*.cs'))
editor=list((root/'unity/Assets/Editor').rglob('*.cs'))
def compile(name,defines,source,extra=()):
    out=tmp/(name+'.dll')
    args=['/nologo','/target:library','/nostdlib+','/langversion:9.0','/unsafe+','/nowarn:0649','/define:'+defines,'/out:"'+str(out)+'"']
    args+=['/reference:"'+str(x)+'"' for x in [*refs,*extra]]
    args+=['"'+str(x.resolve())+'"' for x in source]
    rsp=tmp/(name+'.rsp');rsp.write_text('\n'.join(args))
    subprocess.run([str(u/'NetCoreRuntime/dotnet'),str(u/'DotNetSdkRoslyn/csc.dll'),'@'+str(rsp)],check=True)
    print(name+': API check passed ('+str(len(source))+' source files)',flush=True)
    return out
with tempfile.TemporaryDirectory(prefix='lotv-unity-api-') as d:
    tmp=pathlib.Path(d)
    runtime_editor=compile('Assembly-CSharp','UNITY_EDITOR,UNITY_ANDROID,UNITY_6000_3_OR_NEWER',runtime)
    compile('Assembly-CSharp-Editor','UNITY_EDITOR,UNITY_ANDROID,UNITY_6000_3_OR_NEWER',editor,[runtime_editor])
    compile('LOTV-Android-conditional-runtime','UNITY_ANDROID,UNITY_6000_3_OR_NEWER',runtime)
print('C# reference compile passed. Actual licensed Unity import/build and handset QA remain required.')
