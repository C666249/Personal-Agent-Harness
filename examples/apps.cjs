'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const {Store}=require('../runtime/store.cjs');
const {object,string}=require('../runtime/registry.cjs');
const {Engine}=require('../runtime/engine.cjs');
const {rank,Memory,locate}=require('../runtime/context.cjs');
const {host,fake,event}=require('./host.cjs');
const effect=(id,tool,hint,after=[])=>({id,tool,hint,after});
const rejected={error:'wrong_input'};
const match=({args,effect})=>equal(args,effect.hint);

// A plan is created from explicitly confirmed constraints, not inferred from a model's tool args.
function nexa(h) {
  const days=['2099-04-01','2099-04-02','2099-04-03'];
  const title='六级仔细阅读',at='20:00';
  const schedule=days.map(day=>({day,title,at}));
  h.write('save_plan','保存已核对的三日计划并授权其逐日安排',object({title:string}),ctx=>{
    if(!match(ctx))return rejected;
    return {entity:'plan:'+ctx.task,create:true,expected:{schedule},
      preview:'4 月 1–3 日每天创建一条「六级仔细阅读」，每天 20:00 提醒，共三次。'};
  },{confirm:true,risk:'high'});
  h.write('create_todo','在确认计划内创建指定日期的阅读待办',object({day:string,title:string}),ctx=>{
    if(!match(ctx)||!days.includes(ctx.args.day)||ctx.args.title!==title)return rejected;
    return {entity:'todo:'+ctx.args.day,create:true,expected:{...ctx.args,actor:ctx.actor}};
  });
  h.write('register_alarm','将提醒登记到对应的真实待办',object({day:string,at:string}),ctx=>{
    const todo=ctx.verified.find(x=>x.effect==='todo-'+ctx.args.day);
    if(!match(ctx)||!todo||ctx.args.at!==at)return rejected;
    return {entity:'alarm:'+todo.entity,create:true,expected:{todo:todo.entity,
      at:ctx.args.day+'T'+at+':00+08:00',registered:true}};
  });
  return {start:{goal:'从 4 月 1 日起连续三天练六级仔细阅读，每晚八点提醒，先给我确认。',
      constraints:{days,title,at,zone:'Asia/Shanghai'},effects:[effect('plan','save_plan',{title})]},
    expand(s,x) {
      if(x.effect!=='plan')return [];
      return h.get(x.entity).value.schedule.flatMap(r=>[
        effect('todo-'+r.day,'create_todo',{day:r.day,title:r.title},['plan']),
        effect('alarm-'+r.day,'register_alarm',{day:r.day,at:r.at},['todo-'+r.day])]);
    },
    assess(s) {
      const ids=new Set();
      for(const day of days) {
        const todo=h.get('todo:'+day),alarm=h.get('alarm:todo:'+day);
        if (todo.value?.title!==title || todo.value.day!==day ||
            alarm.value?.todo!=='todo:'+day || alarm.value.at!==day+'T20:00:00+08:00' ||
            alarm.value.registered!==true)return false;
        ids.add(alarm.value.todo);
      }
      return ids.size===days.length&&s.done.length===7;
    }};
}

function music(h) {
  h.seed('library',[{id:'x',title:'日落',artist:'林'},{id:'y',title:'日落',artist:'许'}]);
  h.seed('queue',{playing:'B',mode:'sequential',order:['A','B','C','D','E'],playingNow:true});
  h.read('search_music','查找歌曲及歌手',object({query:string}),ctx=>{
    const rows=h.get('library').value.filter(x=>x.title.includes(ctx.args.query));
    if(!rows.length)return {error:'empty'};
    if(!match(ctx))return rejected;
    return {entity:'library',ids:rows.map(x=>x.id)};
  },{result:object({entity:string,ids:{type:'array',items:string}}),
    resultFor:(_,e)=>({entity:e.entity,ids:e.prepared.ids}),project:r=>({ids:r.ids})});
  h.write('insert_track','选择歌曲，再按原歌单序号插入，不启动播放',object({position:{type:'integer',minimum:1}}),ctx=>{
    const refs=ctx.verified.find(x=>x.effect==='find')?.prepared.ids;
    if(!refs||!match(ctx))return rejected;
    const q=h.get('queue'),n=ctx.constraints.slot;
    if(q.value.playing!==ctx.constraints.current||q.value.mode!=='sequential'||q.rev!==ctx.constraints.revision)
      return {error:'refresh_queue'};
    if(!ctx.selection)return {panel:{kind:'single',title:'选择「日落」的演唱者',
      choices:h.get('library').value.filter(r=>refs.includes(r.id)).map(x=>({id:x.id,label:x.title+' · '+x.artist}))}};
    if(!refs.includes(ctx.selection)||q.value.order.includes(ctx.selection))return rejected;
    const now=q.value.order.indexOf(q.value.playing);
    if(now<0||now+n>q.value.order.length)return {error:'queue_too_short'};
    const order=[...q.value.order];order.splice(now+n,0,ctx.selection);
    return {entity:'queue',expected:{...q.value,order}};
  },{interactive:true});
  h.write('make_playlist','创建包含目标歌曲的歌单',object({name:string}),ctx=>{
    if(!match(ctx))return rejected;
    const insertion=ctx.verified.find(x=>x.effect==='insert')?.prepared.expected;
    const target=insertion?.order[insertion.order.indexOf(insertion.playing)+ctx.constraints.slot];
    if(!target)return {error:'missing_reference'};
    return {entity:'playlist:'+ctx.args.name,create:true,expected:{name:ctx.args.name,tracks:[target]}};
  });
  return {start:{goal:'找《日落》，排在接下来的第三首，当前这首别动。再把它放进新歌单「回家」。',
    constraints:{slot:3,current:'B',revision:h.get('queue').rev},
    effects:[effect('find','search_music',{query:'日落'}),effect('insert','insert_track',{position:3},['find']),
      effect('list','make_playlist',{name:'回家'},['insert'])]},
    assess(s) {
      const ref=s.selections.find(x=>x.effect==='insert')?.value;
      const q=h.get('queue').value;
      return q.playing==='B'&&q.playingNow&&q.mode==='sequential'&&
        equal(q.order,['A','B','C','D',ref,'E'])&&equal(h.get('playlist:回家').value.tracks,[ref]);
    }};
}
function study(h) {
  h.seed('q17',{id:'q17',revision:4,question:'2 + 3 等于几？',options:{A:'4',B:'5'},
    userAnswer:'A',published:{source:'teacher',answer:'B'},inference:'A',topic:'加法'});
  h.seed('lesson',{tag:'加法',explanation:'从 2 开始向前数 3 次，得到 5。'});
  h.read('read_question','读取本题全文，区分原始答案与推断',object({question:string}),ctx=>{
    const q=h.get('q17').value;
    if(!match(ctx))return rejected;
    if(q.revision!==ctx.constraints.revision||q.published?.source!=='teacher'||
        !Object.hasOwn(q.options,q.published.answer))return {error:'source_unknown'};
    return {entity:'q17'};
  },{result:object({entity:string,question:string,options:object({A:string,B:string}),teacher:string,
    user:string,inference:string,topic:string}),
    resultFor:q=>({entity:q.id,question:q.question,options:q.options,teacher:q.published.answer,
      user:q.userAnswer,inference:q.inference,topic:q.topic}),project:r=>r});
  h.read('lookup_lesson','按知识点读取题库解析',object({topic:string}),ctx=>{
    if(!match(ctx)||h.get('q17').value.topic!==ctx.args.topic)return rejected;
    return {entity:'lesson'};
  },{result:object({entity:string,explanation:string}),resultFor:r=>({entity:'lesson',explanation:r.explanation}),
    project:r=>({source:'lesson',explanation:r.explanation})});
  h.write('save_review','创建复盘记录及明日计划',object({question:string}),ctx=>{
    if(!match(ctx))return rejected;
    const q=h.get(ctx.args.question).value;
    return {entity:'study:'+q.id,create:true,expected:{revision:q.revision,source:q.published.source,
      key:q.published.answer,attempt:q.userAnswer,lesson:h.get('lesson').value.explanation,
      plan:'明日复习'+q.topic,tag:q.topic}};
  });
  return {start:{goal:'解释这道错题，保存我的复盘，明天复习。',constraints:{question:'q17',revision:4},
    effects:[effect('question','read_question',{question:'q17'}),
      effect('lesson','lookup_lesson',{topic:'加法'},['question']),
      effect('review','save_review',{question:'q17'},['lesson'])]},
    assess:()=>equal(h.get('study:q17').value,{revision:4,source:'teacher',key:'B',attempt:'A',
      lesson:'从 2 开始向前数 3 次，得到 5。',plan:'明日复习加法',tag:'加法'})};
}
function diary(h) {
  h.seed('past',{owner:h.actor,date:'2099-03-25',topic:'出游',body:'在山顶看星星。',visibility:'private'});
  h.read('search_diary','仅在本账号内按时间与主题查询',object({query:string,alternative:string}),ctx=>{
    const row=h.get('past').value;
    if(!match(ctx))return rejected;
    // The fixture supplies a paraphrase. Production hosts validate these as search terms only.
    const matches=rank([ctx.args.query,ctx.args.alternative],[{id:'past',text:row.topic+' '+row.body}]);
    if(!matches.length||row.owner!==ctx.actor||!row.date.startsWith(ctx.constraints.month))return {error:'empty'};
    return {entity:'past'};
  });
  h.write('save_diary','保存当前用户明确给出的原文',object({date:string}),ctx=>{
    if(!match(ctx))return rejected;
    return {entity:'today',create:true,expected:{owner:ctx.actor,date:ctx.args.date,visibility:'private',
      body:ctx.constraints.quote,source:'user_literal'}};
  });
  h.write('organize_diary','确认后另存整理稿，不覆盖原文',object({summary:string}),ctx=>{
    if(!match(ctx))return rejected;
    return {entity:'summary',create:true,preview:'仅本人可见，另存整理稿：'+ctx.args.summary,
      expected:{owner:ctx.actor,source:'model_summary',originals:['past','today'],summary:ctx.args.summary,
        visibility:'private'}};
  },{confirm:true,risk:'high'});
  return {start:{goal:'今天记下“雨后散步”，找三月的旅行记录，确认后另存一段整理稿。',
    constraints:{month:'2099-03',quote:'雨后散步'},
    effects:[effect('past','search_diary',{query:'旅行',alternative:'出游'}),effect('today','save_diary',{date:'2099-03-31'}),
      effect('summary','organize_diary',{summary:'三月的两个户外片段。'},['past','today'])]},
    assess:()=>h.get('today').value.body==='雨后散步'&&h.get('summary').value.source==='model_summary'?'review':false};
}
const scenarios={nexa,music,study,diary};
function setup(app,{store=new Store(),actor='example',fault,model,decide,policy={},limits}={}) {
  const h=host(store,actor,app,fault),spec=scenarios[app](h);
  const wire=model?{model,requests:[]}:fake(decide);
  const engine=new Engine({store,registry:h.registry,model:wire.model,scope:app,actor,
    authorize:(_,permission)=>[app+'.read',app+'.write','undo'].includes(permission),
    assess:spec.assess,expand:spec.expand,limits,...policy});
  const start={session:'local',permissions:[app+'.read',app+'.write'],...spec.start};
  return {engine,start,h,...wire};
}
function followUp(h,session,receipts,queries) {
  return locate({actor:h.actor,session,receipts,queries,
    read:id=>{const {value,rev}=h.get(id);return value?.title&&{id,rev,actor:value.actor,title:value.title};}});
}
function localNotes(h) {
  return new Memory(h.store,{scope:'nexa',actor:h.actor,permissions:['read','write','export'],automatic:false});
}
module.exports={setup,scenarios,followUp,localNotes,event};
