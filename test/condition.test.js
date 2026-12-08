import {readFileSync} from 'node:fs';
import {aiUsageStatus} from '../server/ai-budget.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {handleCondition,responseCostMicroUsd,validateImages} from '../server/condition-handler.js';
import {applyAssessment,applyReviewedCondition,conditionInputRevision,defectKeys,photoRevision,validateAssessment} from '../src/condition-analysis.js';
import {exportCsv,importPreview} from '../src/domain.js';
const image='data:image/jpeg;base64,/9j/AAAA';
const photos=['front','spine','pages'].map(slot=>({slot,data:image}));
const assessment=()=>({isBook:true,sufficient:true,condition:'Dobry',confidence:'medium',summary:'Zagięte narożniki na okładce.',photoChecks:['front','spine','pages'].map(slot=>({slot,status:'usable',issue:'Ujęcie czytelne.'})),findings:defectKeys.map(key=>({key,status:key==='corners'?'present':'not_visible',evidence:key==='corners'?'Widoczne na okładce':'Nie pokazano całego obszaru'})),limitations:['Nie potwierdzono kompletności kartek.']});
function database(rows=[]){const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE amazon_usage(meter_key TEXT PRIMARY KEY,used INTEGER NOT NULL)');sql.exec(readFileSync(new URL('../drizzle/0003_overrated_bulldozer.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../drizzle/0004_loving_lady_vermin.sql',import.meta.url),'utf8'));for(const [key,used] of rows)sql.prepare('INSERT INTO amazon_usage VALUES (?,?)').run(key,used);return {prepare:q=>({bind:(...v)=>({first:async()=>sql.prepare(q).get(...v)})})};}
const req=(method='POST',data={consent:true,photos},owner='a',origin='https://example.test')=>new Request('https://example.test/api/condition',{method,headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),Origin:origin,'Content-Type':'application/json'},...(method==='POST'?{body:JSON.stringify(data)}:{})});
const provider=(a,usage)=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(a)}]}],...(usage?{usage}:{})});
test('AI analysis authenticates, checks origin and configuration without contacting provider',async()=>{
 let calls=0;const options={fetcher:async()=>{calls++;return provider(assessment());}};
 assert.equal((await handleCondition(req('GET',null,null),{},options)).status,401);
 assert.equal((await handleCondition(req(),{},options)).status,503);
 assert.equal((await handleCondition(req('POST',{},'a','https://evil.test'),{OPENAI_API_KEY:'fake'},options)).status,403);
 assert.deepEqual(await (await handleCondition(req('GET'),{})).json(),{configured:false,requiredSlots:['front','spine','pages'],dailyLimit:20,usage:null});assert.equal(calls,0);
});
test('token usage is priced and monthly 5 USD budget is enforced before provider call',async()=>{
 const usage={input_tokens:1000,input_tokens_details:{cached_tokens:200},output_tokens:100};
 assert.equal(responseCostMicroUsd(usage),500);
 let calls=0;const env={OPENAI_API_KEY:'fake',DB:database()};
 const response=await handleCondition(req(),env,{now:Date.parse('2026-10-31T12:00:00Z'),fetcher:async()=>{calls++;return provider(assessment(),usage);}});
 assert.equal(response.status,200);const body=await response.json();assert.equal(body.usage.canViewCosts,false);assert.equal(body.usage.monthlyUsed,1);assert.equal(body.usage.usedUsd,undefined);const full=await aiUsageStatus(env.DB,'a',Date.parse('2026-10-31T12:00:00Z'));assert.equal(full.usedUsd,.0005);assert.equal(full.remainingUsd,4.9995);assert.equal(full.analyses,1);assert.equal(full.inputTokens,1000);assert.equal(full.outputTokens,100);assert.equal(calls,1);
 const blocked={OPENAI_API_KEY:'fake',DB:database([['ai:cost:a:2026-10',4_960_000]])};
 const denied=await handleCondition(req(),blocked,{now:Date.parse('2026-10-31T12:00:00Z'),fetcher:async()=>{calls++;return provider(assessment(),usage);}});
 assert.equal(denied.status,429);assert.match((await denied.json()).message,/chwilowo niedostępne/);assert.equal(calls,1);
});
test('only consented bounded JPEG images from required distinct slots are accepted',()=>{
 assert.throws(()=>validateImages({photos,consent:false}));assert.throws(()=>validateImages({photos:[...photos,photos[0]],consent:true}));assert.throws(()=>validateImages({photos:photos.map(p=>({...p,data:'https://evil.test/a.jpg'})),consent:true}));assert.throws(()=>validateImages({photos:photos.map(p=>({...p,slot:'back'})),consent:true}));assert.equal(validateImages({photos,consent:true}).length,3);
});
test('provider request has fixed destination, no storage and no browser-visible secrets',async()=>{
 let calls=0;const secret='fake-private-key';const response=await handleCondition(req(),{OPENAI_API_KEY:secret,DB:database()},{fetcher:async(url,options)=>{calls++;assert.equal(url,'https://api.openai.com/v1/responses');const data=JSON.parse(options.body);assert.equal(data.store,false);assert.equal(data.input[0].content.filter(p=>p.type==='input_image').length,3);assert.equal(options.headers.Authorization,'Bearer '+secret);assert.equal(options.redirect,'manual');return provider(assessment());}});
 assert.equal(response.status,200);const text=await response.text();assert.ok(!text.includes(secret));assert.equal(calls,1);
});
test('daily budget survives errors and isolates owners, no provider retries',async()=>{
 const env={OPENAI_API_KEY:'fake',DB:database()};let calls=0;const options={fetcher:async()=>{calls++;return Response.json({private:'secret'},{status:500});},now:Date.parse('2026-10-31T12:00:00Z')};
 for(let i=0;i<20;i++)assert.equal((await handleCondition(req(),env,options)).status,502);
 assert.equal((await handleCondition(req(),env,options)).status,429);assert.equal(calls,20);
 assert.equal((await handleCondition(req('POST',{consent:true,photos},'b'),env,options)).status,502);assert.equal(calls,21);
});
test('billing, spend, rate and credential failures have distinct safe messages',async()=>{
 const cases=[
  [429,'credit_balance_exhausted',402,'Funkcje AI są chwilowo niedostępne'],
  [429,'project_spend_limit_exceeded',429,'Funkcje AI są chwilowo niedostępne'],
  [429,'rate_limit_exceeded',429,'OpenAI chwilowo ogranicza liczbę zapytań'],
  [401,'invalid_api_key',503,'Funkcje AI są chwilowo niedostępne']
 ];
 for(const [providerStatus,code,expectedStatus,message] of cases){
  const env={OPENAI_API_KEY:'fake',DB:database()};
  const response=await handleCondition(req(),env,{fetcher:async()=>Response.json({error:{code,message:'private provider detail'}},{status:providerStatus})});
  assert.equal(response.status,expectedStatus);const body=await response.json();assert.match(body.message,new RegExp(message));assert.ok(!JSON.stringify(body).includes('private provider detail'));
 }
});
test('oversized or malformed provider error bodies are discarded',async()=>{
 for(const body of ['not json','x'.repeat(32769)]){
  const response=await handleCondition(req(),{OPENAI_API_KEY:'fake',DB:database()},{fetcher:async()=>new Response(body,{status:500})});
  assert.equal(response.status,502);assert.ok(!(await response.text()).includes(body.slice(0,20)));
 }
});
test('incomplete, refused, malformed and timed-out analyses never return a usable assessment',async()=>{
 const env={OPENAI_API_KEY:'fake',DB:database()};for(const raw of [{status:'incomplete'}, {status:'completed',output:[{type:'message',content:[{type:'refusal'}]}]}, {status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{}'}]}]}]){const r=await handleCondition(req(),env,{fetcher:async()=>Response.json(raw)});assert.ok(r.status>=400);assert.equal((await r.json()).assessment,undefined);}
 const r=await handleCondition(req(),env,{fetcher:async()=>{throw new DOMException('private detail','TimeoutError');}});assert.equal(r.status,504);assert.ok(!(await r.text()).includes('private detail'));
});
test('applying reviewed observations updates visible defects and preserves unassessed ones',()=>{
 const a=assessment();a.findings.find(f=>f.key==='stains').status='absent';const book={id:'b',title:'Książka',defects:{missing:true,stains:true},condition:'Słaby'};const next=applyAssessment(book,a,'rev','2026-10-31T12:00:00Z');assert.equal(next.condition,'Słaby');assert.equal(next.defects.stains,false);assert.equal(next.defects.missing,true);assert.equal(next.defects.corners,true);assert.equal(book.defects.corners,undefined);assert.equal(next.conditionAssessment.photoRevision,'rev');
 assert.throws(()=>applyAssessment(book,{...a,sufficient:false,condition:null},'rev'));assert.throws(()=>validateAssessment({...a,findings:[a.findings[0]]}));
 assert.throws(()=>validateAssessment({...a,photoChecks:[{slot:'front',status:'retake',issue:'Nieostre'}]}));
 const csv=exportCsv([next]);assert.equal(importPreview(csv,'books.csv').added[0].conditionAssessment.photoRevision,'rev');
});
test('hidden or replaced images invalidate the assessment revision',()=>{
 const photos=[{slot:'front',savedAt:'one'},{slot:'pages',savedAt:'two'}];assert.notEqual(photoRevision(photos),photoRevision([{...photos[0],removed:true},photos[1]]));assert.notEqual(photoRevision(photos),photoRevision([{...photos[0],savedAt:'new'},photos[1]]));
});


test('a late photo assessment cannot replace newer manual condition or edition data',()=>{
 const original={id:'b',isbn:'9780140328721',condition:'Dobry',defects:{}};
 const revision=conditionInputRevision(original);
 const reviewed=applyAssessment(original,assessment(),'photos');
 for(const current of [
  {...original,condition:'Słaby'},
  {...original,defects:{missing:true}},
  {...original,isbn:'9780140328738'},
  {...original,title:'Inne wydanie'}
 ])assert.equal(applyReviewedCondition(current,reviewed,revision),current);
 const current={...original,collection:'Na sprzedaż'};
 const updated=applyReviewedCondition(current,reviewed,revision);
 assert.equal(updated.defects.corners,true);
 assert.equal(updated.collection,current.collection);
});
