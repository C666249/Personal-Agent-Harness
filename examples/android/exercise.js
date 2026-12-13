'use strict';
const display=document.getElementById('screen');
function check(condition,code){if(!condition)throw Error(code);}
function report(message){display.textContent=message;console.log(message);}
function fail(error){report('FAIL '+stage+' '+error+' '+error.stack);}
window.onunhandledrejection=e=>fail(e.reason);

// These are the shipped CJS functions. Only the crypto provider and Store change.
const {Engine,Registry,records,object,string,chat}=createPAH({
  sha256:s=>Native.sha256(s),randomUUID:()=>Native.uuid(),nonce:()=>Native.nonce()
});
const store={
  read(k){
    const text=Native.read(k);
    if (!text) return {value:null,rev:0};
    const [payload,rev]=JSON.parse(text);
    return {value:JSON.parse(payload),rev};
  },
  put(k,value,rev){
    const op=[k,JSON.stringify(value),rev];
    if(this.pending)this.pending.push(op);
    else check(Native.commit(JSON.stringify([op])),'CAS');
    return rev+1;
  },
  atomic(fn){
    // The record adapter only reads before staging writes. This fixture is
    // NOT a generic transaction API for callbacks that read their own writes.
    check(!this.pending,'nested');
    this.pending=[];
    try {
      const result=fn();
      check(!result?.then&&Native.commit(JSON.stringify(this.pending)),'transaction');
      return result;
    } finally {this.pending=null;}
  },
  taskIds({scope,actor,after,limit}){
    const prefix=JSON.stringify(['task',scope,actor]).slice(0,-1);
    const cursor=after?JSON.stringify(['task',scope,actor,after]):'';
    return JSON.parse(Native.keys(prefix+',',prefix+'-',cursor,limit)).map(k=>JSON.parse(k)[3]);
  }
};
const scope='fixture',actor='synthetic',rows=records({store,scope,actor});
const actions=rows.write(({args,effect,selection})=>{
  if (args.value!==effect.value) return {error:'wrong_value'};
  if (effect.id==='gain'&&selection!=='left') return {
    panel:{kind:'single',title:'Channel',choices:[{id:'left',label:'Left'},{id:'right',label:'Right'}]}
  };
  return {entity:effect.id,expected:{value:args.value}};
});
const registry=new Registry().add({...actions,
  name:'set_fader',description:'Change a local test record only',access:'write',permission:'mix',
  parameters:object({value:{type:'number',minimum:0,maximum:1}}),result:object({entity:string}),
  risk:'low',confirm:false,cancellable:false,available:()=>true,recoverable:[],
  execute(e,signal){
    const result=actions.execute(e,signal);
    if (stage==='dispatch') throw Error('lost after SQLite commit');
    return result;
  },
  async undo(e){return actions.undo(e);},
  async verifyUndo(e){return actions.verifyUndo(e);}
});
let requests=0;
const model=chat.adapter({provider:'agnes',model:'scripted-offline',route:'fixture',
  send(req){
    const [effect]=JSON.parse(req.messages[1].content).ready;
    const value=stage==='choose'&&!requests?1.4:effect.id==='gain'?0.25:0.75;
    const tool={id:'call'+(++requests),type:'function',function:{name:'set_fader',
      arguments:JSON.stringify({effect:effect.id,value})}};
    return new Response(JSON.stringify({choices:[{finish_reason:'tool_calls',message:{
      role:'assistant',content:null,tool_calls:[tool]}}]}),{headers:{'content-type':'application/json'}});
  }});
const engine=new Engine({store,scope,actor,registry,model,panelTtlMs:300000,
  authorize:()=>true,assess:rows.exactGoal([
    {effect:'gain',entity:'gain',tool:'set_fader',expected:{value:0.25}},
    {effect:'pan',entity:'pan',tool:'set_fader',expected:{value:0.75}}
  ])});
async function exercise(){
  const tasks=engine.listTasks().items;
  if(stage==='choose'){
    check(!tasks.length,'not clean');
    rows.edit('gain',{value:0.5},0);
    const id=engine.start({session:'qa',goal:'Set two synthetic records',permissions:['mix'],
      effects:[{id:'gain',tool:'set_fader',value:0.25},{id:'pan',tool:'set_fader',value:0.75,after:['gain']}]});
    const view=await engine.run(id);
    check(requests===2&&view.card?.interactive&&view.events.some(e=>e.type==='refused'&&e.reason==='number'),'schema/choice');
    check(rows.get('gain').rev===1&&!rows.get('pan').rev,'premature write');
    report('PASS choose: invalid float blocked, no write, durable panel');
    return;
  }
  check(tasks.length===1&&tasks[0].formatVersion===1,'scoped task');
  const id=tasks[0].id;
  if(stage==='dispatch'){
    const card=engine.view(id).card;
    check(card.interactive&&card.choices[0].id==='left','restored choice');
    const button=document.createElement('button');
    button.textContent=card.choices[0].label+' · 0.25';
    document.body.append(button);
    button.onclick=async()=>{
      button.remove();
      const v=await engine.run(id,{event:{...card,value:card.choices[0].id}});
      check(v.status==='unknown'&&v.unknown==='gain'&&rows.get('gain').rev===2&&!rows.get('pan').rev,'unknown');
      report('PASS dispatch: tap, SQLite commit, receipt lost, dependent write blocked');
    };
    report('READY dispatch');
    return;
  }
  if(stage==='recover'){
    check(engine.view(id).unknown==='gain','pending');
    check(engine.reconcile(id).status==='partial'&&requests===0,'reconcile');
    const result=await engine.run(id,{continuePartial:true});
    check(result.status==='verified'&&requests===1&&rows.get('gain').rev===2&&rows.get('pan').rev===1,'resume');
    const undo=await engine.undoMany(id,['gain','pan']);
    check(!undo.reason&&undo.undone.join(',')==='pan,gain','verified inverse');
    report('PASS recover: only missing effect executed, two async inverses read back');
    return;
  }
  check(engine.view(id).status==='undone'&&requests===0,'terminal');
  check(rows.get('gain').rev===3&&rows.get('gain').value.value===0.5&&
    rows.get('pan').rev===2&&rows.get('pan').value===null,'native final');
  report('PASS readback: process restart, native rows restored, no duplicate write');
}
exercise().catch(fail);
