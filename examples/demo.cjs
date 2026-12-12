'use strict';
const {setup,scenarios,event}=require('./apps.cjs');
(async()=>{
  for(const app of Object.keys(scenarios)) {
    const {engine,start,h}=setup(app);
    const id=engine.start(start);
    let r=await engine.run(id);
    let inputs=0;
    while(r.card) {
      if(++inputs>2)throw Error('unexpected repeated prompt');
      console.log(app,'模拟用户操作：',r.card.kind,r.card.title);
      r=await engine.run(id,{event:event(r.card,r.card.kind==='confirm'?true:'y')});
    }
    console.log(app,r.status,r.goalState,'已核验效果',r.verified,'离线模型请求',r.cost.requests);
    if (r.status!==(app==='diary'?'scope_verified':'verified')) process.exitCode=1;
    h.store.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
