import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {notify,quotaNotifications} from '../server/notification-events.js';
import {handleNotifications} from '../server/notifications-handler.js';
function environment(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../drizzle/0004_loving_lady_vermin.sql',import.meta.url),'utf8'));
 const wrap=(q,args=[])=>({bind:(...values)=>wrap(q,values),async first(){return sql.prepare(q).get(...args)||null;},async all(){return {results:sql.prepare(q).all(...args)};},async run(){return sql.prepare(q).run(...args);}});return {DB:{prepare:wrap}};
}
const req=(owner='alice',body)=>new Request('https://books.test/api/notifications',{method:body?'PATCH':'GET',headers:{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@example.test',origin:'https://books.test','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
const event={key:'same-event',kind:'condition',title:'Analiza zakończona',body:'Sprawdź wynik.'};
const list=async(env,owner='alice')=>(await handleNotifications(req(owner),env)).json();
test('events persist, deduplicate and isolate readers and read state across accounts',async()=>{
 const env=environment();await notify(env.DB,'alice',event);await notify(env.DB,'alice',event);assert.equal((await list(env)).items.length,1);assert.equal((await list(env)).unread,1);assert.equal((await list(env,'bob')).items.length,0);
 await notify(env.DB,'bob',event);await handleNotifications(req('bob',{id:event.key,owner:'alice'}),env);assert.equal((await list(env)).unread,1);assert.equal((await list(env,'bob')).unread,0);
 await handleNotifications(req('alice',{id:event.key}),env);await notify(env.DB,'alice',event);assert.equal((await list(env)).unread,0);
});
test('mark all keeps later arrivals unread and supports more than the visible 100 events',async()=>{
 const env=environment();await notify(env.DB,'alice',event,Date.parse('2026-01-01T10:00:00Z'));
 for(let i=0;i<105;i++)await notify(env.DB,'alice',{...event,key:'later-'+i},Date.parse('2026-01-01T12:00:00Z'));
 assert.equal((await list(env)).items.length,100);assert.equal((await list(env)).unread,106);
 assert.equal((await handleNotifications(req('alice',{all:true,before:'2026-01-01T11:00:00.000Z'}),env)).status,200);assert.equal((await list(env)).unread,105);
});
test('notification API rejects anonymous, cross-site, stale-account and arbitrary create requests',async()=>{
 const env=environment();assert.equal((await handleNotifications(new Request('https://books.test/api/notifications'),env)).status,401);
 const cross=req('alice',{all:true,before:new Date().toISOString()});cross.headers.set('origin','https://other.test');assert.equal((await handleNotifications(cross,env)).status,403);
 const stale=req('alice');stale.headers.set('x-library-owner','bob');assert.equal((await handleNotifications(stale,env)).status,409);
 assert.equal((await handleNotifications(new Request('https://books.test/api/notifications',{method:'POST',headers:{'oai-authenticated-user-id':'alice','oai-authenticated-user-email':'alice@example.test'}}),env)).status,405);
 assert.equal((await handleNotifications(req('alice',{all:true}),env)).status,400);
});
test('quota warnings are unique per user/period, contain no costs, and do not fire early',async()=>{
 const env=environment(),now=Date.now();await quotaNotifications(env.DB,'alice',{dailyRemaining:6,monthlyRemaining:11},now);assert.equal((await list(env)).unread,0);
 for(let i=0;i<2;i++)await quotaNotifications(env.DB,'alice',{dailyRemaining:5,monthlyRemaining:10},now);
 const data=await list(env);assert.equal(data.unread,2);assert.ok(!/USD|OpenAI|budżet/i.test(JSON.stringify(data)));
 await quotaNotifications(env.DB,'bob',{dailyRemaining:5,monthlyRemaining:99},now);assert.equal((await list(env,'bob')).unread,1);
});
