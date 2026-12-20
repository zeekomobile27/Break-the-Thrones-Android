#!/usr/bin/env python3
"""Exercise the actual CI wrapper without accessing a Maven server."""
import os, pathlib, subprocess, tempfile
ROOT = pathlib.Path(__file__).resolve().parents[2]
WRAPPER = ROOT / "backend/scripts/run-android-unit-tests.sh"
RETRY = """Could not get resource 'https://repo.maven.apache.org/maven2/junit/junit/4.13.2/junit-4.13.2.pom'.
Received status code 429 from server: Too Many Requests"""
ALT = """Could not get resource 'https://repo1.maven.org/maven2/org/hamcrest/hamcrest-core/1.3/hamcrest-core-1.3.pom'.
Received status code 503 from server"""
def run(scenarios, expected, endpoints):
    import json
    with tempfile.TemporaryDirectory() as d:
        p=pathlib.Path(d)
        (p/"responses.json").write_text(json.dumps(scenarios))
        (p/"gradlew").write_text("""#!/usr/bin/env python3
import json, pathlib, sys
p=pathlib.Path('calls')
calls=p.read_text().splitlines() if p.exists() else []
assert sys.argv[2:]==['--no-daemon','-PbttOfflinePreview=true',':app:testDebugUnitTest','--tests','*WorldFieldMissionTest']
scenario=json.loads(pathlib.Path('responses.json').read_text())[len(calls)]
p.write_text('\n'.join(calls+[sys.argv[1]])+'\n')
print(scenario[1])
sys.exit(scenario[0])
""".replace("p.write_text('\n'.join(calls+[sys.argv[1]])+'\n')","p.write_text('\\n'.join(calls+[sys.argv[1]])+'\\n')"))
        (p/"gradlew").chmod(0o755)
        result=subprocess.run(["bash",str(WRAPPER),"--no-daemon","-PbttOfflinePreview=true",":app:testDebugUnitTest","--tests","*WorldFieldMissionTest"],cwd=p,env={**os.environ,"BTT_JUNIT_RETRY_BASE_SECONDS":"0"},text=True,capture_output=True)
        assert result.returncode==expected,(result.returncode,result.stdout,result.stderr)
        assert (p/"calls").read_text().splitlines()==["-PbttJUnitCentral="+e for e in endpoints],result.stderr
run([(1,RETRY),(0,"BUILD SUCCESSFUL")],0,["primary","alternate"])
run([(1,RETRY),(1,ALT),(0,"BUILD SUCCESSFUL")],0,["primary","alternate","primary"])
run([(1,RETRY),(1,ALT),(1,RETRY)],1,["primary","alternate","primary"])
run([(1,"e: file:///app/Example.kt:7: reference"),(0,"not reached")],1,["primary"])
run([(1,RETRY+"\nThere were failing tests."),(0,"not reached")],1,["primary"])
run([(1,"Received status code 429 from server: Too Many Requests https://repo.maven.apache.org/maven2/other/library.pom"),(0,"not reached")],1,["primary"])
run([(0,"BUILD SUCCESSFUL")],0,["primary"])
print("PASS 87 CI wrapper: primary/alternate verified, bounded retries, success, permanent failure and genuine test/compile errors preserved")
