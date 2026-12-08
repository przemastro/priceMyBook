import {readFileSync} from 'node:fs';
import {aiUsageStatus} from '../server/ai-budget.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {handleAssistant,validateAssistantAnswer,validateAssistantInput} from '../server/assistant-handler.js';

function database(rows=[]){const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE amazon_usage(meter_key TEXT PRIMARY KEY,used INTEGER NOT NULL)');sql.exec(readFileSync(new URL('../drizzle/0003_overrated_bulldozer.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../drizzle/0004_loving_lady_vermin.sql',import.meta.url),'utf8'));for(const [key,used] of rows)sql.prepare('INSERT INTO amazon_usage VALUES (?,?)').run(key,used);return {prepare:q=>({bind:(...v)=>({first:async()=>sql.prepare(q).get(...v)})})};}
const context={currentPage:'detail',book:{title:'Test',author:'Autor',isbn:'9780140328721',condition:'Dobry',collection:'Na sprzedaż',defects:['corners'],valuation:{recommended:30,low:25,high:35,confidence:'Niska'}},summary:{books:1,unsold:1,sold:0,withoutValuation:0,estimatedValue:30,profit:0}};
const req=(data={action:'next_step',question:'',context},owner='a',origin='https://example.test')=>new Request('https://example.test/api/assistant',{method:'POST',headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)});
const answer={title:'Następny krok',answer:'Sprawdź zdjęcia książki.',bullets:['Dodaj okładkę','Dodaj grzbiet'],action:'open_photos',actionLabel:'Przejdź do zdjęć',copyText:'',caution:'Ocena wymaga dobrych zdjęć.'};
const provider=(value=answer,usage={input_tokens:100,output_tokens:50})=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}],usage});

test('assistant accepts only bounded actions, context and safe structured answers',()=>{
 assert.equal(validateAssistantInput({action:'next_step',context}).context.book.title,'Test');
 assert.throws(()=>validateAssistantInput({action:'custom',question:'x',context}));
 assert.throws(()=>validateAssistantInput({action:'unknown',context}));
 assert.equal(validateAssistantAnswer(answer).action,'open_photos');
 assert.equal(validateAssistantAnswer({...answer,action:'open_listing'}).action,'open_listing');
 assert.throws(()=>validateAssistantAnswer({...answer,action:'delete_book'}));
});
test('assistant authenticates, checks same origin and never contacts provider when unavailable',async()=>{
 let calls=0,fetcher=async()=>{calls++;return provider();};
 assert.equal((await handleAssistant(req(undefined,null),{DB:database(),OPENAI_API_KEY:'fake'},{fetcher})).status,401);
 assert.equal((await handleAssistant(req(undefined,'a','https://evil.test'),{DB:database(),OPENAI_API_KEY:'fake'},{fetcher})).status,403);
 assert.equal((await handleAssistant(req(),{DB:database()},{fetcher})).status,503);assert.equal(calls,0);
});
test('assistant uses fixed Responses endpoint, structured output, no storage and shared budget',async()=>{
 let calls=0;const secret='private-key',env={DB:database(),OPENAI_API_KEY:secret};
 const response=await handleAssistant(req(),env,{now:Date.parse('2026-11-01T12:00:00Z'),fetcher:async(url,options)=>{calls++;assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(options.headers.Authorization,'Bearer '+secret);const body=JSON.parse(options.body);assert.equal(body.store,false);assert.equal(body.text.format.type,'json_schema');assert.equal(body.text.format.strict,true);return provider();}});
 assert.equal(response.status,200);const body=await response.json();assert.equal(body.answer.title,'Następny krok');assert.equal(body.usage.monthlyUsed,1);assert.equal(body.usage.canViewCosts,false);assert.equal(body.usage.usedUsd,undefined);assert.equal(calls,1);assert.ok(!JSON.stringify(body).includes(secret));
});
test('assistant refuses calls beyond the shared monthly budget',async()=>{
 let calls=0;const env={DB:database([['ai:cost:a:2026-11',4_960_000]]),OPENAI_API_KEY:'fake'};const response=await handleAssistant(req(),env,{now:Date.parse('2026-11-01T12:00:00Z'),fetcher:async()=>{calls++;return provider();}});assert.equal(response.status,429);assert.match((await response.json()).message,/chwilowo niedostępne/);assert.equal(calls,0);
});
test('assistant uses Workers-compatible manual redirects and never follows a redirect',async()=>{
 let calls=0;
 const response=await handleAssistant(req(),{DB:database(),OPENAI_API_KEY:'fake'},{fetcher:async(url,options)=>{calls++;assert.equal(options.redirect,'manual');return new Response(null,{status:302,headers:{Location:'https://example.invalid'}});}});
 assert.equal(response.status,502);assert.equal(calls,1);assert.match((await response.json()).message,/przekierowanie/);
});
