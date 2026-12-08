import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {reserveAiRequest,finalizeAiRequest,aiUsageStatus,aiUsageForViewer} from '../server/ai-budget.js';
import {handleAssistant} from '../server/assistant-handler.js';
import {handleLiveVoice, relayLiveVoice, liveVoiceCost, liveVoiceReservation} from '../server/live-voice.js';
import {isQuickNext} from '../src/voice-actions.js';
import {handleCondition} from '../server/condition-handler.js';
const now=Date.parse('2026-11-04T12:00:00Z');
function database(rows=[]){const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE amazon_usage(meter_key TEXT PRIMARY KEY,used INTEGER NOT NULL)');sql.exec(readFileSync(new URL('../drizzle/0003_overrated_bulldozer.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../drizzle/0004_loving_lady_vermin.sql',import.meta.url),'utf8'));for(const [key,used] of rows)sql.prepare('INSERT INTO amazon_usage VALUES (?,?)').run(key,used);return {prepare:q=>({bind:(...values)=>({first:async()=>sql.prepare(q).get(...values)})})};}
const request=(path='/api/condition',owner='alice',email='reader@example.test')=>new Request('https://books.test'+path,{headers:{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':email}});
test('the global budget aggregates old accounts and permits only one concurrent final reservation',async()=>{
 const db=database([['ai:cost:old-a:2026-11',2_500_000],['ai:cost:old-b:2026-11',2_450_000]]);
 const results=await Promise.allSettled([reserveAiRequest(db,'alice',now,'condition'),reserveAiRequest(db,'bob',now,'assistant')]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected').length,1);
 assert.equal((await aiUsageStatus(db,'alice',now)).usedUsd,5);
 assert.equal((await aiUsageStatus(db,'bob',now)).usedUsd,5);
});
test('finalization releases only its own reservation, is idempotent, and never resets another pending call',async()=>{
 const db=database(),first=await reserveAiRequest(db,'alice',now,'assistant');await reserveAiRequest(db,'bob',now,'condition');
 await finalizeAiRequest(db,'alice',first,'assistant',{input_tokens:100,output_tokens:50});
 const status=await aiUsageStatus(db,'alice',now);assert.equal(status.usedUsd,.05012);assert.equal(status.assistantQuestions,1);
 await finalizeAiRequest(db,'alice',first,'assistant',{input_tokens:1});assert.equal((await aiUsageStatus(db,'alice',now)).usedUsd,status.usedUsd);
});
test('owner sees separate voice, photo, assistant and legacy budget amounts',async()=>{
 const db=database([['ai:cost:old:2026-11',125_000]]);
 const voice=await reserveAiRequest(db,'alice',now,'voice_live',liveVoiceReservation);
 await finalizeAiRequest(db,'alice',voice,'voice_live',{},7_000);
 const photos=await reserveAiRequest(db,'alice',now,'condition');
 await finalizeAiRequest(db,'alice',photos,'condition',{input_tokens:2_500});
 await reserveAiRequest(db,'alice',now,'assistant');
 const {costsUsd,usedUsd}=await aiUsageStatus(db,'alice',now);
 assert.deepEqual(costsUsd,{voice:.007,photos:.001,assistant:.05,other:.125});
 assert.equal(usedUsd,.183);
});
test('quick voice navigation accepts only the standalone next command',()=>{
 assert.equal(isQuickNext(' Dalej. '),true);
 assert.equal(isQuickNext('nie idź dalej'),false);
 assert.equal(isQuickNext('co dalej?'),false);
});
test('100 monthly calls share a limit across features, isolate users and reset next month',async()=>{
 const db=database();for(let n=0;n<100;n++){
  const at=Date.parse('2026-11-01T12:00:00Z')+Math.floor(n/20)*86400000,feature=n%2?'assistant':'condition';
  const reservation=await reserveAiRequest(db,'alice',at,feature);await finalizeAiRequest(db,'alice',reservation,feature,{input_tokens:1});
 }
 const at=Date.parse('2026-11-06T12:00:00Z');await assert.rejects(reserveAiRequest(db,'alice',at),/Miesięczny limit 100/);
 const status=await aiUsageStatus(db,'alice',at);assert.equal(status.monthlyUsed,100);assert.equal(status.monthlyRemaining,0);assert.equal(status.dailyUsed,0);
 await reserveAiRequest(db,'bob',at);await reserveAiRequest(db,'alice',Date.parse('2026-12-01T12:00:00Z'));
});
test('legacy daily attempts count toward monthly quota without charging blocked attempts',async()=>{
 const db=database([['ai:daily:alice:2026-11-01',80],['ai:daily:alice:2026-11-04',20]]);
 await assert.rejects(reserveAiRequest(db,'alice',now),/Dzienny limit 20/);
 await assert.rejects(reserveAiRequest(db,'alice',now+86400000),/Miesięczny limit 100/);
 assert.equal((await aiUsageStatus(db,'alice',now)).monthlyUsed,100);
});
test('public views contain only own quotas; only the configured authenticated owner sees global costs',async()=>{
 const db=database(),env={AI_BUDGET_ADMIN_EMAIL:'owner@example.test'};await reserveAiRequest(db,'bob',now);
 const regular=await aiUsageForViewer(db,request(),env,now);assert.equal(regular.dailyUsed,0);assert.equal(regular.monthlyUsed,0);assert.equal(regular.canViewCosts,false);
 assert.deepEqual(Object.keys(regular).sort(),['available','canViewCosts','dailyLimit','dailyRemaining','dailyResetsAt','dailyUsed','monthlyLimit','monthlyRemaining','monthlyResetsAt','monthlyUsed'].sort());
 const admin=await aiUsageForViewer(db,request('/api/condition','owner-id','OWNER@example.test'),env,now);assert.equal(admin.canViewCosts,true);assert.equal(admin.usedUsd,.05);assert.equal(admin.limitUsd,5);
 assert.equal((await aiUsageForViewer(db,request('/api/condition?admin=true'),{},now)).canViewCosts,false);
});
test('both feature GET routes hide money and tokens and retain owner view',async()=>{
 const db=database(),env={DB:db,OPENAI_API_KEY:'fake',AI_BUDGET_ADMIN_EMAIL:'owner@example.test'};
 for(const [handler,path] of [[handleAssistant,'/api/assistant'],[handleCondition,'/api/condition']]){
  const ordinary=await (await handler(request(path),env,{now})).json();assert.equal(ordinary.usage.usedUsd,undefined);assert.equal(ordinary.usage.inputTokens,undefined);assert.equal(ordinary.usage.monthlyLimit,100);
  const admin=await (await handler(request(path,'owner-id','owner@example.test'),env,{now})).json();assert.equal(admin.usage.canViewCosts,true);assert.equal(admin.usage.limitUsd,5);
 }
});
test('budget rejection responses hide financial amounts for readers in both features',async()=>{
 for(const [handler,path,data] of [[handleAssistant,'/api/assistant',{action:'custom',question:'Co robić dalej?',context:{}}],[handleCondition,'/api/condition',{consent:true,photos:['front','spine','pages'].map(slot=>({slot,data:'data:image/jpeg;base64,/9j/AAAA'}))}]]){
  const env={DB:database([['ai:cost:someone:2026-11',4_960_000]]),OPENAI_API_KEY:'fake',AI_BUDGET_ADMIN_EMAIL:'owner@example.test'};
  const req=new Request('https://books.test'+path,{method:'POST',headers:{'oai-authenticated-user-id':'reader','oai-authenticated-user-email':'reader@example.test',origin:'https://books.test','content-type':'application/json'},body:JSON.stringify(data)});
  const response=await handler(req,env,{now,fetcher:()=>{throw Error('Provider must not be called');}});assert.equal(response.status,429);const body=await response.json();assert.equal(body.usage.canViewCosts,false);assert.equal(body.usage.usedUsd,undefined);assert.ok(!/USD|budżet|token/i.test(JSON.stringify(body)));assert.equal(body.usage.monthlyUsed,0);
 }
});

class TestSocket extends EventTarget {
 readyState=0;
 sent=[];
 accept(){this.readyState=1;}
 send(value){this.sent.push(JSON.parse(value));}
 close(){this.readyState=3;this.dispatchEvent(new Event('close'));}
 receive(data){this.dispatchEvent(new MessageEvent('message',{data:typeof data==='object'&&!(data instanceof ArrayBuffer)?JSON.stringify(data):data}));}
}
test('live voice streams audio, detects turns, and accepts only the pending tool output',()=>{
 const browser=new TestSocket(),provider=new TestSocket();
 let settled;
 relayLiveVoice(browser,provider,cost=>{settled=cost;});
 assert.equal(provider.sent[0].session.audio.output.voice,'cedar');
 assert.equal(provider.sent[0].session.audio.input.turn_detection.type,'server_vad');
 provider.receive({type:'session.updated'});
 assert.deepEqual(browser.sent.pop(),{type:'ready'});
 browser.receive(new ArrayBuffer(4800));
 assert.equal(provider.sent.at(-1).type,'input_audio_buffer.append');
 provider.receive({type:'input_audio_buffer.speech_started'});
 assert.deepEqual(browser.sent.at(-1),{type:'interrupt'});
 provider.receive({type:'input_audio_buffer.committed'});
 assert.deepEqual(browser.sent.at(-1),{type:'activity',state:'processing'});
 assert.equal(provider.sent.at(-1).type,'response.create');
 provider.receive({type:'response.created',response:{id:'resp_1'}});
 provider.receive({type:'response.done',response:{status:'completed',usage:{input_tokens:3,output_tokens:5},
  output:[{type:'function_call',name:'guide',call_id:'call_1',arguments:'{"action":"prices","isbn":""}'}]}});
 assert.equal(browser.sent.at(-1).type,'tools');
 const count=provider.sent.length;
 browser.receive({type:'tool',id:'foreign',text:'ignore'});
 assert.equal(provider.sent.length,count);
 browser.receive({type:'tool',id:'call_1',text:'Cena orientacyjna to 42 zł.'});
 assert.equal(provider.sent.at(-2).item.output,'Cena orientacyjna to 42 zł.');
 assert.equal(provider.sent.at(-1).type,'response.create');
 provider.receive({type:'response.created',response:{id:'resp_2'}});
 provider.receive({type:'response.output_audio.delta',delta:'AAABAA==',item_id:'item_1',content_index:0});
 assert.equal(browser.sent.at(-1).type,'audio');
 provider.receive({type:'response.done',response:{status:'completed',usage:{input_token_details:{audio_tokens:10},output_token_details:{audio_tokens:5}}}});
 assert.deepEqual(browser.sent.at(-1),{type:'activity',state:'waiting'});
 browser.close();
 assert.equal(settled,330);
});

test('guided prompts reuse the Cedar session without adding conversation history',()=>{
 const browser=new TestSocket(),provider=new TestSocket();
 let settled;
 relayLiveVoice(browser,provider,cost=>{settled=cost;});
 provider.receive({type:'session.updated'});
 const id='12345678-1234-1234-1234-123456789abc';
 browser.receive({type:'speak',id,text:'Pokaż grzbiet.'});
 const response=provider.sent.at(-1).response;
 assert.equal(response.conversation,'none');
 assert.equal(response.input[0].content[0].text,'Pokaż grzbiet.');
 provider.receive({type:'response.output_audio.delta',delta:'AAABAA=='});
 assert.deepEqual(browser.sent.at(-1),{type:'speech_audio',id,delta:'AAABAA=='});
 provider.receive({type:'response.done',response:{status:'completed',usage:{output_token_details:{audio_tokens:5}}}});
 assert.deepEqual(browser.sent.at(-1),{type:'speech_done',id,completed:true});
 browser.close();
 assert.equal(settled,100);
});

test('voice can confirm a scanned ISBN after eight provider responses and still honors the cost limit', t=>{
 const browser=new TestSocket(),provider=new TestSocket();
 relayLiveVoice(browser,provider,()=>{});
 t.after(()=>{if(browser.readyState===1)browser.close();});
 provider.receive({type:'session.updated'});
 for(const action of ['start','scan','help','help','next']){
  provider.receive({type:'input_audio_buffer.committed'});
  assert.equal(provider.sent.at(-1).type,'response.create');
  provider.receive({type:'response.done',response:{status:'completed',usage:{input_tokens:3,output_tokens:5},
   output:[{type:'function_call',name:'guide',call_id:action,arguments:JSON.stringify({action,isbn:''})}]}});
  assert.equal(JSON.parse(browser.sent.at(-1).calls[0].args).action,action);
  browser.receive({type:'tool',id:action,text:action==='next'?'Oceń stan egzemplarza.':'Gotowe.'});
  assert.deepEqual(provider.sent.at(-1),{type:'response.create',response:{tool_choice:'none'}});
  provider.receive({type:'response.done',response:{status:'completed',usage:{input_tokens:3,output_tokens:5}}});
 }
 assert.equal(browser.readyState,1);
 provider.receive({type:'input_audio_buffer.committed'});
 provider.receive({type:'response.done',response:{status:'completed',usage:{input_tokens:12000}}});
 provider.receive({type:'input_audio_buffer.committed'});
 assert.equal(browser.sent.at(-1).type,'ended');
 assert.match(browser.sent.at(-1).message,/bieżącego kroku/);
});

test('live voice reserves the common budget and rejects requests from another origin',async()=>{
 const db=database([['ai:cost:old-a:2026-11',5_000_001-liveVoiceReservation]]);
 await assert.rejects(reserveAiRequest(db,'alice',now,'voice_live',liveVoiceReservation),/budżet/);
 const req=new Request('https://books.test/api/voice/live',{headers:{Upgrade:'websocket',Origin:'https://other.test'}});
 const response=await handleLiveVoice(req,{DB:db},null,()=>{throw Error('Unexpected provider call');});
 assert.equal(response.status,403);
 assert.equal(liveVoiceCost({input_tokens:100,input_token_details:{text_tokens:90,audio_tokens:10},output_tokens:10,output_token_details:{text_tokens:5,audio_tokens:5}}),266);
 assert.equal(liveVoiceCost({input_tokens:100,input_token_details:{text_tokens:90,audio_tokens:10,cached_tokens_details:{text_tokens:90,audio_tokens:10}}}),9);
});
