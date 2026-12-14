import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const restore=html.slice(html.indexOf('function restoreResult(){'),html.indexOf('async function fetchRanking(){'));
function boot(patch={}){const raw=JSON.stringify({playerName:'A',play:null,elapsedMs:12345.67,moveCount:60,retired:false,submitStatus:'failed',countStatus:'countPending',version:'v1',...patch});const state={runId:42,audio:'keep'};const c=vm.createContext({state,RESULT_KEY:'r',safeRead:()=>raw,buildResult(){},showScreen(){},fetchRanking(){},scoreQueue:{list:()=>[]}});vm.runInContext(restore,c);return{c,state,raw};}
test('valid result keeps exact millisecond precision and unknown telemetry without retry',()=>{const x=boot();assert.equal(x.c.restoreResult(),true);assert.equal(x.state.elapsedMs,12345.67);assert.equal(x.state.countStatus,'countUnknown');});
test('restore cannot overwrite live controls from extra saved properties',()=>{const x=boot({runId:999,audio:'bad'});assert.equal(x.c.restoreResult(),true);assert.equal(x.state.runId,42);assert.equal(x.state.audio,'keep');});
test('present play must have matching start name and valid ID; null UUID failure is displayable',()=>{const p={id:'10000000-0000-4000-8000-000000000001',name:'A',clientVersion:'v1'};assert.equal(boot({play:p}).c.restoreResult(),true);for(const play of [{...p,name:'Other'},{...p,id:'bad'},{...p,clientVersion:2}])assert.equal(boot({play}).c.restoreResult(),false);});
const persist=html.slice(html.indexOf('function persistResult(){'),html.indexOf('async function finishGame('));
const render=html.slice(html.indexOf('function renderSubmission(){'),html.indexOf('function buildResult(){'));
test('failed result storage is disclosed and retryable without a false saved claim',()=>{let status,raw=null,blocked=true;const c=vm.createContext({state:{mode:'RESULT',play:{id:'x'},submitStatus:'pending'},RESULT_KEY:'r',resultStored:true,resultSnapshot:()=>({score:1}),safeWrite:(k,v)=>{if(!blocked)raw=v},safeRead:()=>raw,setText:(el,key)=>status=key,el:{submitStatus:{}},$:()=>({classList:{toggle(){}}})});vm.runInContext(persist+render,c);c.persistResult();c.renderSubmission();assert.equal(status,'resultUnsaved');blocked=false;c.persistResult();c.renderSubmission();assert.equal(status,'scorePending');});
const endSource=html.slice(html.indexOf('async function finishGame('),html.indexOf('function renderSubmission(){'));
const buildSource=html.slice(html.indexOf('function buildResult(){'),html.indexOf('function goHomeFromResult(){'));
for(const accepted of [true,false])test('outcome ACK '+accepted+' cannot confirm start, even after restoring the saved result',async()=>{
 const count={hidden:false},state={mode:'PLAYING',runId:1,startTime:1,playerName:'',moveCount:60,elapsedMs:0};
 let attempts=0,saved;
 const c=vm.createContext({
   state,el:{resultTitle:{},resultTime:{},resultMoves:{}},$:id=>{assert.equal(id,'countStatus');return count},
   setText:(el,key)=>{el.key=key},performance:{now:()=>1001},
   renderSubmission(){},prepareBottleResultShare(){},stopActiveLoops(){state.runId++},
   persistResult(){saved=JSON.stringify(state)},safeRead:()=>saved,RESULT_KEY:'result',resultStored:true,
   resultSnapshot:()=>({...state}),showScreen(){},fetchRanking(){},playSound(){},launchConfetti(){},
   recordPlayOnlyOnce:async()=>{attempts++;return accepted},fetchPlayStats(){}
 });
 vm.runInContext(endSource+buildSource+restore,c);
 await c.finishGame('clear');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(attempts,1);
 assert.equal(state.countStatus,accepted?'countRecorded':'countUnknown'); // preserve outcome receipt
 assert.equal(count.key,'countUnknown');
 assert.equal(count.hidden,false);
 count.key=null;
 assert.equal(c.restoreResult(),true);
 assert.equal(count.key,'countUnknown');
 assert.equal(attempts,1);
 Object.assign(state,{mode:'READY',finished:false,startTime:0,elapsedMs:0});
 await c.finishGame('retire');
 assert.equal(count.hidden,true);
 assert.equal(attempts,1);
});


const retryBinding=html.slice(html.indexOf("$('retrySendBtn').onclick="),html.indexOf("$('retryRankingBtn').onclick="));
const accessors=html.slice(html.indexOf('function safeRead(key)'),html.indexOf('function initApp(){'));
const queueBody=html.split('<script id="score-queue">')[1].split('</script>')[0];
const results=html.slice(html.indexOf('function resultSnapshot(){'),html.indexOf('async function fetchRanking(){'));
const key='binkarabin:result:v1',flush=()=>new Promise(resolve=>setImmediate(resolve));
const record=n=>({id:'10000000-0000-4000-8000-'+String(n).padStart(12,'0'),name:'A',clientVersion:'1'});
function tabs(){
 let seq=100;
 const disk=new Map(),store={blocked:false,removeItem:k=>disk.delete(k),get length(){return disk.size},key:i=>[...disk.keys()][i],getItem:k=>disk.get(k)??null,
   setItem(k,v){if(store.blocked)throw Error('Quota');disk.set(k,v)}};
 const calls=[];
 function open(play,waitFor=''){
   let release;const gate=new Promise(resolve=>{release=resolve});
   const state={mode:'PLAYING',runId:1,startTime:1,playerName:play?.name??'',play,moveCount:60,elapsedMs:0};
   const count={},status={},retry={classList:{toggle(){}}};
   const c=vm.createContext({
     state,localStorage:store,crypto:{randomUUID:()=>record(++seq).id},
     GAME_SLUG:'binkarabin',CLIENT_VERSION:'1',performance:{now:()=>12346.67},
     el:{submitStatus:status,resultTitle:{},resultTime:{},resultMoves:{}},$:id=>id==='countStatus'?count:retry,
     setText:(el,k)=>{el.key=k},stopActiveLoops(){state.runId++},playSound(){},showScreen(){},fetchRanking(){},fetchPlayStats(){},prepareBottleResultShare(){},launchConfetti(){},
     async sbRpc(name,p){
       calls.push(name);if(waitFor===name)await gate;
       if(name==='record_game_play')return {accepted:true};
       assert.equal(name,'submit_score_once_shared_v1');
       return [{accepted:true,result_display_name:p.p_display_name,result_normalized_name:p.p_display_name,result_first_score:p.p_score,
         result_best_score:p.p_score,result_play_count:1,is_first_play:true,is_new_best:true,was_duplicate:false}];
     }
   });
   vm.runInContext(accessors+queueBody+'\n'+results+'\nthis.queue=scoreQueue;'+retryBinding,c);
   return {c,state,count,status,release,retry};
 }
 return {open,store,disk,calls,markers:()=>[...disk.keys()].filter(k=>k.startsWith(key+':outcome:'))};
}
for(const waitFor of ['record_game_play','submit_score_once_shared_v1'])
for(const end of ['retire','clear'])test('late '+waitFor+' leaves newer '+end+' visible and restorable',async()=>{
 const {open,disk,calls}=tabs(),a=open(record(1),waitFor);
 await a.c.finishGame('clear');await flush();
 const b=open(end==='retire'?null:record(2));await b.c.finishGame(end);await flush();
 const final=disk.get(key);
 a.release();await a.c.queue.drain();await flush();
 assert.equal(a.status.key,'rankingSent');assert.equal(JSON.parse(disk.get(a.c.queue.prefix+record(1).id)).state,'submitted');
 assert.equal(disk.get(key),final);assert.equal(b.count.key,'countUnknown');
 assert.equal(disk.get(key+':outcome:'+b.state.outcomeId),'1');assert.equal(disk.has(key+':outcome:'+a.state.outcomeId),false);
 assert.equal(b.status.key,end==='retire'?'notSubmitted':'rankingSent');
 const seen=calls.length,fresh=open(null);
 assert.equal(fresh.c.restoreResult(),true);await fresh.c.queue.drain();
 assert.equal(fresh.state.retired,end==='retire');assert.equal(fresh.state.play?.id,b.state.play?.id);
 assert.equal(fresh.count.key,'countUnknown');assert.equal(fresh.state.playRecordAccepted,true);assert.equal(fresh.status.key,b.status.key);assert.equal(calls.length,seen);
});
for(const occupied of [false,true])test('explicit quota retry preserves '+(occupied?'another result':'its own result'),async()=>{
 const {store,open,disk,calls}=tabs(),a=open(record(3));
 store.blocked=true;await a.c.finishGame('clear');await flush();
 assert.equal(a.status.key,'resultUnsaved');assert.deepEqual(calls,['record_game_play']);
 store.blocked=false;
 if(occupied){const b=open(null);await b.c.finishGame('retire');await flush()}
 const previous=disk.get(key);
 a.retry.onclick();await a.c.queue.drain();
 assert.equal(JSON.parse(disk.get(a.c.queue.prefix+record(3).id)).state,'submitted');
 if(occupied)assert.equal(disk.get(key),previous);
 else assert.equal(JSON.parse(disk.get(key)).play.id,record(3).id);
 const fresh=open(null);assert.equal(fresh.c.restoreResult(),true);
 assert.equal(fresh.status.key,occupied?'notSubmitted':'rankingSent');assert.equal(fresh.count.key,'countUnknown');
});
test('receipt must match the restored result, not just its UUID',async()=>{
 const {open,disk}=tabs(),a=open(record(4));await a.c.finishGame('clear');await flush();
 const id=a.c.queue.prefix+record(4).id,item=JSON.parse(disk.get(id));
 for(const field of Object.keys(item.payload)){
   disk.set(id,JSON.stringify({...item,payload:{...item.payload,[field]:'other'}}));
   const b=open(null);assert.equal(b.c.restoreResult(),true);assert.notEqual(b.status.key,'rankingSent');
 }
});

test('reopen retries a sending score by UUID only, without a second outcome call',async()=>{
 const {open,calls,disk}=tabs(),a=open(record(5),'submit_score_once_shared_v1');
 await a.c.finishGame('clear');await flush();
 const slot=a.c.queue.prefix+record(5).id,packet=JSON.parse(disk.get(slot)).payload;
 const b=open(null);assert.equal(b.c.restoreResult(),true);await b.c.queue.drain();
 assert.equal(b.status.key,'rankingSent');assert.equal(b.count.key,'countUnknown');
 assert.deepEqual(JSON.parse(disk.get(slot)).payload,packet);
 a.release();await a.c.queue.drain();
 const c=open(null);assert.equal(c.c.restoreResult(),true);await c.c.queue.drain();
 assert.equal(c.status.key,'rankingSent');assert.equal(c.count.key,'countUnknown');
 assert.deepEqual(calls,['record_game_play','submit_score_once_shared_v1','submit_score_once_shared_v1']);
});

for(const named of [false,true])for(const end of ['clear','retire'])
test('only the current '+(named?'named':'anonymous')+' '+end+' owns an outcome marker',async()=>{
 const {open,disk,calls,markers}=tabs();
 const a=open(named?record(6):null,'record_game_play');
 await a.c.finishGame(end);await flush();
 const b=open(named?record(7):null,'record_game_play');
 await b.c.finishGame(end);await flush();
 assert.notEqual(a.state.outcomeId,b.state.outcomeId);
 const before=disk.get(key);
 a.release();await flush();
 assert.deepEqual(markers(),[]);
 const pending=open(null);assert.equal(pending.c.restoreResult(),true);
 assert.equal(pending.state.playRecordAccepted,false);assert.equal(pending.count.key,'countUnknown');
 b.release();await flush();
 assert.equal(disk.get(key),before);assert.deepEqual(markers(),[key+':outcome:'+b.state.outcomeId]);
 const restored=open(null);assert.equal(restored.c.restoreResult(),true);
 assert.equal(restored.state.playRecordAccepted,true);assert.equal(restored.state.countStatus,'countRecorded');
 assert.equal(restored.count.key,'countUnknown');assert.equal(calls.filter(n=>n==='record_game_play').length,2);
 const next=open(null);await next.c.finishGame('retire');await flush();
 assert.deepEqual(markers(),[key+':outcome:'+next.state.outcomeId]);
 next.c.goHomeFromResult();assert.deepEqual(markers(),[]);
});
test('without UUID the anonymous outcome cannot be inferred on reload; old embedded ACK stays supported',async()=>{
 const {open,disk,markers}=tabs(),a=open(null);a.c.crypto=undefined;
 await a.c.finishGame('clear');await flush();
 assert.equal(a.state.playRecordAccepted,true);assert.deepEqual(markers(),[]);
 const restored=open(null);assert.equal(restored.c.restoreResult(),true);
 assert.equal(restored.state.countStatus,'countUnknown');assert.equal(restored.count.key,'countUnknown');
 const old=JSON.parse(disk.get(key));delete old.outcomeId;old.countStatus='countRecorded';disk.set(key,JSON.stringify(old));
 const legacy=open(null);assert.equal(legacy.c.restoreResult(),true);
 assert.equal(legacy.state.playRecordAccepted,true);assert.equal(legacy.count.key,'countUnknown');
});
