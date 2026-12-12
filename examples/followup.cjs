'use strict';
// A second, explicit request, using only fresh, verified IDs from a prior Nexa demo.
// Unlike the four deterministic entry fixtures, there are no expected model arguments here.
const {Engine}=require('../runtime/engine.cjs');
const {object,string}=require('../runtime/registry.cjs');
const {fake}=require('./host.cjs');
const {followUp}=require('./apps.cjs');

function retime(prior,task,{session='local',model}={}) {
  const h=prior.h;
  const refs=prior.engine.referencesFor(task).filter(x=>x.effect.startsWith('todo-'));
  const alternatives=['05:30','17:30']; // local AM/PM ambiguity supplied by host
  const fresh=(id,rev)=>refs.some(x=>x.id===id&&x.rev===rev&&x.session===session&&
    x.actor===h.actor&&x.expires>Date.now()&&h.get(x.id).rev===x.rev);

  h.read('pick_existing','用原意或改写检索，选择同一会话的既有任务',object({queries:{
    type:'array',minItems:1,maxItems:4,items:string}}),ctx=>{
    const {choices}=followUp(h,session,refs,ctx.args.queries);
    if (!choices.length)return {error:'empty'};
    if(!ctx.selection)return {panel:{kind:'single',title:'哪一天的阅读？',choices:choices.map(c=>{
      const v=h.get(c.id).value;
      return {id:c.id,label:v.day+' · '+v.title};
    })}};
    const selected=choices.find(c=>c.id===ctx.selection);
    if(!selected||!fresh(selected.id,selected.rev))return {error:'stale_target'};
    return {entity:selected.id};
  },{interactive:true});

  h.write('retime_existing','选择时间，核对原生提醒再改时间',object({}),ctx=>{
    const chosen=ctx.verified.find(x=>x.effect==='which');
    if(!chosen||!fresh(chosen.entity,chosen.rev))return {error:'stale_target'};
    const entity='alarm:'+chosen.entity,alarm=h.get(entity);
    const prev=prior.engine.referencesFor(task).find(x=>x.id===entity);
    if (!prev || alarm.rev!==prev.rev || alarm.value.todo!==chosen.entity) return {error:'stale_alarm'};
    if(!ctx.selection)return {panel:{kind:'single',title:'上午还是下午？',
      choices:alternatives.map(id=>({id,label:id}))}};
    if(!alternatives.includes(ctx.selection))return {error:'invalid_time'};
    const day=h.get(chosen.entity).value.day;
    const expected={...alarm.value,at:day+'T'+ctx.selection+':00+08:00'};
    return {entity,expected,preview:day+' 的阅读提醒改为 '+ctx.selection+'（北京时间）'};
  },{interactive:true,confirm:true,risk:'high'});

  const wire=model?{model}:fake(({ready},req)=>{
    if (ready[0].tool!=='pick_existing')return {};
    const last=req.messages.at(-1);
    const miss=last.role==='tool' && JSON.parse(last.content).code==='empty';
    return {queries:miss||ready[0].selection?['练阅读','仔细阅读']:['精读']};
  });
  const engine=new Engine({store:h.store,scope:'nexa',registry:h.registry,actor:h.actor,model:wire.model,
    authorize:(_,p)=>['nexa.read','nexa.write','undo'].includes(p),
    assess(s){
      const id=s.selections.find(x=>x.effect==='which')?.value;
      const at=s.selections.find(x=>x.effect==='time')?.value;
      const alarm=h.get('alarm:'+id).value,todo=h.get(id);
      return fresh(id,todo.rev)&&alternatives.includes(at)&&alarm.todo===id&&
        alarm.at===todo.value.day+'T'+at+':00+08:00'&&alarm.registered;
    }});
  const id=engine.start({session,permissions:['nexa.read','nexa.write'],
    goal:'把刚才那条阅读提醒调整到五点半，先让我核对。',
    constraints:{zone:'Asia/Shanghai',alternatives},effects:[
      {id:'which',tool:'pick_existing'},{id:'time',tool:'retime_existing',after:['which']}]});
  return {engine,id,...wire};
}
module.exports={retime};
