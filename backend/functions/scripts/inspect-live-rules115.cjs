const fs=require('node:fs'),path=require('node:path'),{initializeApp,applicationDefault}=require('firebase-admin/app'),{getSecurityRules}=require('firebase-admin/security-rules');
const PROJECT='break-the-thrones',root=path.resolve(__dirname,'../../..');
const normalize=s=>s.replace(/\r\n/g,'\n').trim();
(async()=>{
 const args=process.argv.slice(2);
 if(args.length!==2||args[0]!=='--project='+PROJECT||!args[1].startsWith('--backup='))throw Error('Use --project=break-the-thrones --backup=/absolute/private/file.rules');
 const backup=args[1].slice('--backup='.length);
 if(!path.isAbsolute(backup)||fs.existsSync(backup)||backup.startsWith(root+path.sep))throw Error('Use a new absolute private path outside the repository');
 if(Object.keys(process.env).some(k=>k.endsWith('EMULATOR_HOST'))||process.env.FUNCTIONS_EMULATOR==='true')throw Error('Emulator environment forbidden');
 const app=initializeApp({credential:applicationDefault(),projectId:PROJECT});
 const rules=await getSecurityRules(app).getFirestoreRuleset();
 if(rules.source.length!==1)throw Error('Multiple deployed rules sources; back them up from Console and review manually');
 const deployed=rules.source[0].content;
 fs.writeFileSync(backup,deployed,{flag:'wx',mode:0o600});
 const known=['firestore.rules','backend/firestore.transition115.rules','backend/firestore.live.rules'].find(f=>normalize(fs.readFileSync(path.join(root,f),'utf8'))===normalize(deployed));
 if(!known){console.error('BACKUP SAVED: current deployed rules differ from known source. STOP and review; no rules or functions changed.');process.exitCode=2;return;}
 console.log('BACKUP SAVED; exact reviewed source matches '+known+'. No cloud changes.');
})().catch(e=>{console.error('Read-only rules inspection failed: '+e.message);process.exitCode=1;});
