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

