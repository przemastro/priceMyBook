import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {encryptSecret,decryptSecret,reserveRequest,cachedUpstream,usageStatus,HOST,editionMatches,searchCandidates} from '../server/amazon-core.js';
import {handleAmazon} from '../server/amazon-handler.js';
const master='ab'.repeat(32),secret='test-key-not-real-1234567890',now=Date.parse('2026-10-31T12:00:00Z');
function database(){const sqlite=new DatabaseSync(':memory:');sqlite.exec('CREATE TABLE amazon_credentials(owner TEXT PRIMARY KEY,ciphertext TEXT NOT NULL,iv TEXT NOT NULL,enabled INTEGER DEFAULT 0,request_limit INTEGER DEFAULT 100,updated_at TEXT);CREATE TABLE amazon_usage(meter_key TEXT PRIMARY KEY,used INTEGER DEFAULT 0);CREATE TABLE amazon_cache(owner TEXT,cache_key TEXT,payload TEXT,expires_at INTEGER,PRIMARY KEY(owner,cache_key));');const db={prepare(sql){return{bind(...values){return{run:async()=>({meta:{changes:Number(sqlite.prepare(sql).run(...values).changes)}}),first:async()=>sqlite.prepare(sql).get(...values)??null,_sql:sql,_values:values};}};},async batch(statements){sqlite.exec('BEGIN');try{const result=statements.map(s=>({meta:{changes:Number(sqlite.prepare(s._sql).run(...s._values).changes)}}));sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};return {db,sqlite};}
const req=(path,{method='GET',owner='owner-a',email,data,origin='https://example.test'}={})=>new Request('https://example.test/api/amazon/'+path,{method,headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),...(email?{'oai-authenticated-user-email':email}:{}),...(method==='POST'?{'Origin':origin,'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});
const env=db=>({DB:db,AMAZON_ENCRYPTION_KEY:master});
async function credential(db){const encrypted=await encryptSecret(secret,'owner-a',master);return {...encrypted,enabled:1,request_limit:100};}
test('encryption uses distinct IVs and binds credentials to their owner',async()=>{const a=await encryptSecret(secret,'owner-a',master),b=await encryptSecret(secret,'owner-a',master);assert.notEqual(a.ciphertext,b.ciphertext);assert.equal(await decryptSecret(a,'owner-a',master),secret);assert.ok(!a.ciphertext.includes(secret));await assert.rejects(()=>decryptSecret(a,'owner-b',master));});
test('key save requires identity and same-origin JSON; key is never returned',async()=>{const {db,sqlite}=database();const forbidden=await handleAmazon(req('key',{method:'POST',owner:null,data:{key:secret}}),env(db));assert.equal(forbidden.status,401);assert.equal((await handleAmazon(req('key',{method:'POST',origin:'https://evil.test',data:{key:secret}}),env(db))).status,403);let calls=0;const response=await handleAmazon(req('key',{method:'POST',data:{key:secret}}),env(db),{fetcher:()=>{calls++;}});assert.equal(response.status,200);assert.ok(!(await response.text()).includes(secret));assert.equal(calls,0);assert.ok(!JSON.stringify(sqlite.prepare('SELECT * FROM amazon_credentials').all()).includes(secret));const status=await handleAmazon(req('status'),env(db));const data=await status.json();assert.equal(data.enabled,true);assert.equal(data.limit,100);assert.equal(data.ciphertext,undefined);});
test('another signed-in user cannot inspect saved credential or use its quota',async()=>{const {db}=database();await handleAmazon(req('key',{method:'POST',data:{key:secret}}),env(db));const response=await handleAmazon(req('status',{owner:'owner-b'}),env(db));assert.equal((await response.json()).configured,false);assert.equal((await handleAmazon(req('lookup',{method:'POST',owner:'owner-b',data:{isbn:'9780140328721'}}),env(db))).status,409);});
test('rolling request budget does not reset at calendar month boundary',async()=>{const {db}=database();await reserveRequest(db,'owner-a',1,now);await assert.rejects(()=>reserveRequest(db,'owner-a',1,now+86400000),e=>e.code==='local_limit');assert.equal((await usageStatus(db,'owner-a',now+86400000)).rolling31Days,1);await reserveRequest(db,'owner-a',1,now+33*86400000);});
test('minute budget blocks the 11th attempt without incrementing other meters',async()=>{const {db}=database();for(let i=0;i<10;i++)await reserveRequest(db,'owner-a',100,now);await assert.rejects(()=>reserveRequest(db,'owner-a',100,now));assert.equal((await usageStatus(db,'owner-a',now)).rolling31Days,10);await reserveRequest(db,'owner-a',100,now+60000);});
test('six-hour cache hit avoids upstream call and budget use',async()=>{const {db}=database(),cred=await credential(db);let calls=0;const fetcher=async(url,options)=>{calls++;assert.equal(url.hostname,HOST);assert.equal(url.searchParams.get('country'),'PL');assert.equal(options.headers['X-RapidAPI-Key'],secret);return Response.json({status:'OK',data:{products:[]}});};const args={db,owner:'owner-a',credential:cred,master,path:'/search',params:{query:'9780140328721',page:1},fetcher,now};assert.equal((await cachedUpstream(args)).cached,false);assert.equal((await cachedUpstream(args)).cached,true);assert.equal(calls,1);assert.equal((await usageStatus(db,'owner-a',now)).rolling31Days,1);await cachedUpstream({...args,now:now+7*3600000});assert.equal(calls,2);});
test('upstream errors are counted, never retried or reflected with secrets',async()=>{const {db}=database(),cred=await credential(db);let calls=0;await assert.rejects(()=>cachedUpstream({db,owner:'owner-a',credential:cred,master,path:'/search',params:{query:'x'},fetcher:async()=>{calls++;return new Response(secret,{status:403});},now}),e=>e.code==='upstream_auth'&&!e.message.includes(secret));assert.equal(calls,1);assert.equal((await usageStatus(db,'owner-a',now)).rolling31Days,1);});
test('invalid ISBN and paused integration cannot trigger a paid request',async()=>{const {db}=database();let calls=0;const options={fetcher:()=>{calls++;},now};await handleAmazon(req('key',{method:'POST',data:{key:secret}}),env(db),options);assert.equal((await handleAmazon(req('lookup',{method:'POST',data:{isbn:'bad'}}),env(db),options)).status,400);await handleAmazon(req('pause',{method:'POST',data:{}}),env(db),options);assert.equal((await handleAmazon(req('lookup',{method:'POST',data:{isbn:'9780140328721'}}),env(db),options)).status,409);assert.equal(calls,0);});
test('ISBN confirmation checks exact edition; candidate URLs stay on Amazon.pl',()=>{assert.equal(editionMatches({product_information:{'ISBN-10':'0140328726'}},'9780140328721'),true);assert.equal(editionMatches({product_information:{'ISBN-13':'9780804429573'}},'9780140328721'),false);assert.equal(searchCandidates({products:[{asin:'0140328726',product_url:'https://evil.test',product_title:'Book'}]})[0].url,null);});
test('search -> edition check -> offers stays separate from sale/valuation records',async()=>{const {db}=database();let calls=0;await handleAmazon(req('key',{method:'POST',data:{key:secret}}),env(db),{now});const fetcher=async url=>{calls++;return Response.json({status:'OK',data:url.pathname==='/search'?{products:[{asin:'0140328726',product_title:'Test book'}]}:url.pathname==='/product-details'?{product_information:{'ISBN-13':'9780140328721'}}:{product_offers:[{seller:'Test seller',product_condition:'Used - Good',product_price:'20.00',currency:'PLN'}]}});};const options={fetcher,now};const input={isbn:'9780140328721',asin:'0140328726'};assert.equal((await handleAmazon(req('offers',{method:'POST',data:input}),env(db),options)).status,400);await handleAmazon(req('lookup',{method:'POST',data:input}),env(db),options);const response=await handleAmazon(req('offers',{method:'POST',data:input}),env(db),options);const result=await response.json();assert.equal(result.editionVerified,true);assert.equal(result.offers.length,1);assert.equal(calls,3);assert.equal(result.valuation,undefined);});
test('weekly quota stops requests even when rolling budget allows more',async()=>{const {db}=database();await db.prepare('INSERT INTO amazon_usage(meter_key,used) VALUES (?,500)').bind('week:owner-a:2026-10-26').run();await assert.rejects(()=>reserveRequest(db,'owner-a',9000,now));assert.equal((await usageStatus(db,'owner-a',now)).rolling31Days,0);});
test('concurrent reservations cannot overspend the remaining budget',async()=>{const {db}=database();const results=await Promise.allSettled(Array.from({length:8},()=>reserveRequest(db,'owner-a',3,now)));assert.equal(results.filter(r=>r.status==='fulfilled').length,3);assert.equal((await usageStatus(db,'owner-a',now)).rolling31Days,3);});
test('cache is separated by credential owner and failed responses are not cached',async()=>{const {db}=database(),cred=await credential(db);let calls=0;const fetcher=async()=>{calls++;return Response.json({status:'OK',data:{products:[]}});};await cachedUpstream({db,owner:'owner-a',credential:cred,master,path:'/search',params:{query:'x'},fetcher,now});const encrypted=await encryptSecret(secret,'owner-b',master);await cachedUpstream({db,owner:'owner-b',credential:{...encrypted,enabled:1,request_limit:100},master,path:'/search',params:{query:'x'},fetcher,now});assert.equal(calls,2);});
test('unconfirmed edition stops before requesting product offers',async()=>{const {db}=database();await handleAmazon(req('key',{method:'POST',data:{key:secret}}),env(db),{now});const calls=[];const fetcher=async url=>{calls.push(url.pathname);return Response.json({status:'OK',data:url.pathname==='/search'?{products:[{asin:'0140328726'}]}:{product_information:{'ISBN-10':'080442957X'}}});};const input={isbn:'9780140328721',asin:'0140328726'};await handleAmazon(req('lookup',{method:'POST',data:input}),env(db),{fetcher,now});const result=await handleAmazon(req('offers',{method:'POST',data:input}),env(db),{fetcher,now});assert.equal(result.status,422);assert.deepEqual(calls,['/search','/product-details']);});

test('transport failures distinguish timeout from network errors without exposing details or retrying',async()=>{
 for(const [name,code,status] of [['TimeoutError','upstream_timeout',504],['TypeError','upstream_network',502]]){
  const {db}=database();await handleAmazon(req('key',{method:'POST',data:{key:secret}}),env(db),{now});let calls=0;
  const response=await handleAmazon(req('lookup',{method:'POST',data:{isbn:'9780140328721'}}),env(db),{now,fetcher:async()=>{calls++;const error=new Error(secret);error.name=name;throw error;}});
  assert.equal(response.status,status);const data=await response.json();assert.equal(data.error,code);assert.ok(!JSON.stringify(data).includes(secret));assert.equal(calls,1);assert.equal((await usageStatus(db,'owner-a',now)).rolling31Days,1);
 }
});
test('timeout during response body is reported as timeout and never cached',async()=>{
 const {db}=database(),cred=await credential(db);
 await assert.rejects(()=>cachedUpstream({db,owner:'owner-a',credential:cred,master,path:'/search',params:{query:'x'},now,fetcher:async()=>({ok:true,text:async()=>{throw new DOMException('Timed out','TimeoutError');}})}),e=>e.code==='upstream_timeout');
 assert.equal(await db.prepare('SELECT payload FROM amazon_cache LIMIT 1').bind().first(),null);
});

test('Workers-compatible requests reject upstream redirects without forwarding credentials or caching',async()=>{
 const {db}=database(),cred=await credential(db);let calls=0;
 await assert.rejects(()=>cachedUpstream({db,owner:'owner-a',credential:cred,master,path:'/search',params:{query:'x'},now,fetcher:async(url,options)=>{
  calls++;assert.equal(options.redirect,'manual');
  assert.equal(new Request(url,options).redirect,'manual');
  return new Response(null,{status:302,headers:{Location:'https://elsewhere.test'}});
 }}),e=>e.code==='upstream_redirect');
 assert.equal(calls,1);
 assert.equal(await db.prepare('SELECT payload FROM amazon_cache LIMIT 1').bind().first(),null);
});

 test('metadata endpoint verifies edition, reuses cache and never fetches offers',async()=>{
 const {db}=database();await handleAmazon(req('key',{method:'POST',data:{key:secret}}),env(db),{now});
 const calls=[];let wrong=false;
 const fetcher=async url=>{calls.push(url.pathname);return Response.json({status:'OK',data:url.pathname==='/search'?{products:[{asin:'0140328726'}]}:{product_title:'Matilda',product_information:{'ISBN-13':wrong?'9780804429573':'9780140328721',Author:'Roald Dahl',Publisher:'Puffin','Publication date':'1 October 2007'}}});};
 const input={isbn:'9780140328721',asin:'0140328726'};const options={fetcher,now};
 assert.equal((await handleAmazon(req('metadata',{method:'POST',data:input}),env(db),options)).status,400);
 await handleAmazon(req('lookup',{method:'POST',data:input}),env(db),options);
 const response=await handleAmazon(req('metadata',{method:'POST',data:input}),env(db),options);assert.equal(response.status,200);
 const data=await response.json();assert.equal(data.book.title,'Matilda');assert.equal(data.book.author,'Roald Dahl');assert.equal(data.book.year,'2007');
 await handleAmazon(req('metadata',{method:'POST',data:input}),env(db),options);assert.deepEqual(calls,['/search','/product-details']);
 await db.prepare('DELETE FROM amazon_cache WHERE owner=? AND cache_key=?').bind('owner-a','/product-details?asin=0140328726&country=PL').run();wrong=true;
 assert.equal((await handleAmazon(req('metadata',{method:'POST',data:input}),env(db),options)).status,422);
 });

test('owner migrates the saved key for members and controls shared pause and resume', async () => {
 const {db}=database();
 const adminEmail='admin@example.test';
 const sharedEnv={...env(db),AI_BUDGET_ADMIN_EMAIL:adminEmail};
 const member={owner:'owner-b',email:'member@example.test'};
 const admin={email:adminEmail};
 const post=(path,identity,data)=>req(path,{...identity,method:'POST',data});
 const lookup={isbn:'9780140328721'};
 const fetcher=async (_url, options)=>{
  assert.equal(options.headers['X-RapidAPI-Key'],secret);
  return Response.json({status:'OK',data:{products:[]}});
 };
 await handleAmazon(post('key',admin,{key:secret}),env(db),{now});
 assert.equal((await handleAmazon(post('key',member,{key:secret}),sharedEnv,{now})).status,403);
 const adminStatus=await (await handleAmazon(req('status',admin),sharedEnv,{now})).json();
 assert.equal(adminStatus.enabled,true);
 assert.equal(adminStatus.canManage,true);
 const memberStatus=await (await handleAmazon(req('status',member),sharedEnv,{now})).json();
 assert.equal(memberStatus.enabled,true);
 assert.equal(memberStatus.canManage,false);
 assert.ok(!JSON.stringify(memberStatus).includes(secret));
 const options={now,fetcher};
 assert.equal((await handleAmazon(post('lookup',member,lookup),sharedEnv,options)).status,200);
 assert.equal((await usageStatus(db,member.owner,now,true)).week,1);
 assert.equal((await usageStatus(db,'owner-a',now,true)).week,0);
 assert.equal((await handleAmazon(post('pause',member,{}),sharedEnv,options)).status,403);
 await handleAmazon(post('pause',admin,{}),sharedEnv,options);
 assert.equal((await handleAmazon(post('lookup',member,lookup),sharedEnv,options)).status,409);
 await handleAmazon(post('resume',admin,{}),sharedEnv,options);
 assert.equal((await handleAmazon(post('lookup',member,lookup),sharedEnv,options)).status,200);
});

test('shared usage stops at the global cap across concurrent users and counts earlier usage', async () => {
 const {db}=database();
 await db.prepare('INSERT INTO amazon_usage(meter_key,used) VALUES (?,?)').bind('daily:previous-owner:2026-10-15',9999).run();
 const results=await Promise.allSettled(['a','b','c'].map(owner=>reserveRequest(db,owner,100,now,true)));
 assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
 assert.equal(results.filter(result=>result.status==='rejected'&&result.reason.code==='local_limit').length,2);
});

test('the shared weekly allowance resets on Monday at midnight in Warsaw', async () => {
 const {db}=database();
 const reset=Date.parse('2026-11-01T23:00:00Z');
 await db.prepare('INSERT INTO amazon_usage(meter_key,used) VALUES (?,?)').bind('week:owner-a:2026-10-26',99).run();
 await reserveRequest(db,'owner-a',100,reset-1,true);
 await assert.rejects(()=>reserveRequest(db,'owner-a',100,reset-1,true), error=>error.code==='local_limit');
 await reserveRequest(db,'owner-a',100,reset,true);
 assert.equal((await usageStatus(db,'owner-a',reset,true)).week,1);
});
