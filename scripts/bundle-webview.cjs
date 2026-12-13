'use strict';
// Build only the explicit portable module graph. No eval, Node shims or network.
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const modules=['runtime/common','runtime/checkpoint','runtime/registry','runtime/planner',
  'runtime/context','runtime/interaction','adapters/chat','runtime/records','runtime/engine'];
const load=file=>fs.readFileSync(path.join(root,file+'.cjs'),'utf8');
const source=modules.map(file=>{
  const body=load(file).replace(/require\('([.][^']+)[.]cjs'\)/g,(_,relative)=>{
    const name=path.posix.join(path.posix.dirname(file),relative);
    if (!modules.includes(name)&&name!=='runtime/platform') throw Error('Unexpected dependency '+name);
    return 'get('+JSON.stringify(name)+')';
  });
  if (body.includes('require(')) throw Error('Non-portable dependency in '+file);
  return JSON.stringify(file)+':function(module){\n'+body+'\n}';
});
const bundle=`(function(platform){
  'use strict';
  const factories={${source.join(',\n')}};
  const cache=new Map([['runtime/platform',platform]]);
  function get(id) {
    if (!cache.has(id)) {
      const module={exports:{}};
      factories[id](module);
      cache.set(id,module.exports);
    }
    return cache.get(id);
  }
  return Object.freeze({Engine:get('runtime/engine').Engine,records:get('runtime/records').records,
    ...get('runtime/registry'),...get('runtime/context'),chat:get('adapters/chat'),ui:get('runtime/interaction')});
})`;
module.exports=bundle;
if (require.main===module) process.stdout.write('globalThis.createPAH='+bundle+';\n');
