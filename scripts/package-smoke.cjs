'use strict';
// Exercise the tarball as a consumer. No registry lookups or install scripts.
const {execFileSync}=require('node:child_process');
const {mkdtempSync,rmSync,writeFileSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {tmpdir}=require('node:os');
const assert=require('node:assert/strict');
const cwd=mkdtempSync(join(tmpdir(),'pah-package-'));
const run=(exe,args,dir=cwd)=>execFileSync(exe,args,{encoding:'utf8',cwd:dir,stdio:['ignore','pipe','inherit']});
try {
  const [tar]=JSON.parse(run('npm',['pack','--json','--ignore-scripts','--offline','--pack-destination',cwd],resolve(__dirname,'..')));
  assert(tar.files.every(x=>/^(?:README\.md|package\.json|index\.(?:cjs|d\.ts)|(?:runtime|adapters)\/[a-z]+\.cjs)$/.test(x.path)));
  writeFileSync(join(cwd,'package.json'),'{"private":true}');
  run('npm',['install','--ignore-scripts','--offline','--no-fund','--no-audit','--no-package-lock','./'+tar.filename]);
  const consumer=`
import {Engine,Store,Registry,chat,records,object,string,validate,Schema} from '@c666249/personal-agent-harness';
const level:Schema={type:'number',minimum:0,maximum:1};
validate(.25,level);
// @ts-expect-error: 'float' is not the JSON Schema name
const invalid:Schema={type:'float'};
const store=new Store(), scope='music', actor='qa';
const rows=records({store,scope,actor});
const registry=new Registry().add({
  name:'gain', description:'Fixture', access:'write', permission:'adjust',
  parameters:object({level}), result:object({entity:string}), risk:'low',
  confirm:false, cancellable:false, available:()=>true, recoverable:[],
  ...rows.write(c=>c.args.level===.25?{entity:'left',expected:{level:.25}}:{error:'wrong_level'})
});
const profiles=chat.createProfiles({test:{stream:false,requireDone:false,echo:false,tools:true}});
const model=chat.adapter({provider:'test',profiles,model:'fake',route:'fixture',send:()=>Response.json({
  choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[
    {id:'one',type:'function',function:{name:'gain',arguments:JSON.stringify({effect:'adjust',level:.25})}}
  ]}}]
})});
const engine=new Engine({store,scope,actor,registry,model,authorize:(_,p)=>['adjust','undo'].includes(p),
  assess:rows.exactGoal([{entity:'left',effect:'adjust',tool:'gain',expected:{level:.25}}])});
(async()=>{
  try {
    const id=engine.start({session:'test',goal:'set gain to .25',permissions:['adjust'],effects:[{id:'adjust',tool:'gain'}]});
    const v=await engine.run(id);
    if(v.status!=='verified'||rows.get('left').rev!==1) throw Error('installed run');
    const result=await engine.undoMany(id,['adjust']);
    if(result.reason||rows.get('left').value!==null||rows.get('left').rev!==2) throw Error('installed undo');
    console.log('installed consumer: verified write + verified undo');
  } finally {store.close();}
})();
`;
  writeFileSync(join(cwd,'consumer.cts'),consumer);
  const compiler=process.env.PAH_TSC?resolve(process.env.PAH_TSC):'tsc';
  process.stdout.write(run(compiler,['--version']));
  try {run(compiler,['--strict','--target','ES2022','--module','Node16','consumer.cts']);}
  catch (e) {process.stderr.write(e.stdout||'');throw e;}
  process.stdout.write(run(process.execPath,['consumer.cjs']));
  console.log(tar.filename,tar.files.length+' files',tar.integrity);
} finally {rmSync(cwd,{force:true,recursive:true});}
