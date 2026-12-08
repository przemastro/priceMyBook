import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleDraft} from '../server/draft-handler.js';
function environment(){
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../drizzle/0002_mature_whiplash.sql',import.meta.url),'utf8'));
 const wrap=(sql,args=[])=>({bind:(...values)=>wrap(sql,values),async first(){return db.prepare(sql).get(...args)||null;}});
 return {DB:{prepare:wrap}};
}
const draft={version:1,kind:'collect',page:'edit',active:null,draft:{id:'book-1',title:'Solaris'},isbn:'',unsaved:true,savedAt:new Date().toISOString()};
const req=(owner='alice',body)=>new Request('https://books.test/api/library/draft',{method:body?'PUT':'GET',headers:{'oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@example.test',origin:'https://books.test','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
test('draft resumes on another device; stale writes and clears cannot replace newer work',async()=>{
 const env=environment();
 assert.deepEqual(await (await handleDraft(req(),env)).json(),{draft:null,revision:0});
 assert.equal((await handleDraft(req('alice',{draft,expectedRevision:0}),env)).status,200);
 assert.deepEqual((await (await handleDraft(req(),env)).json()).draft,draft);
 const newer={...draft,draft:{...draft.draft,title:'Updated'}};
 assert.equal((await handleDraft(req('alice',{draft:newer,expectedRevision:1}),env)).status,200);
 for(const stale of [draft,null])assert.equal((await handleDraft(req('alice',{draft:stale,expectedRevision:1}),env)).status,409);
 assert.equal((await (await handleDraft(req(),env)).json()).draft.draft.title,'Updated');
 assert.equal((await handleDraft(req('alice',{draft:null,expectedRevision:2}),env)).status,200);
 assert.deepEqual(await (await handleDraft(req(),env)).json(),{draft:null,revision:3});
 assert.equal((await handleDraft(req('alice',{draft,expectedRevision:0}),env)).status,409);
});
test('drafts isolate accounts and reject unauthenticated, cross-site, malformed and wrong-owner requests',async()=>{
 const env=environment();await handleDraft(req('alice',{draft,expectedRevision:0}),env);
 assert.deepEqual(await (await handleDraft(req('bob'),env)).json(),{draft:null,revision:0});
 assert.equal((await handleDraft(new Request('https://books.test/api/library/draft'),env)).status,401);
 const cross=req('bob',{draft,expectedRevision:0});cross.headers.set('origin','https://other.test');assert.equal((await handleDraft(cross,env)).status,403);
 const stale=req('bob',{draft,expectedRevision:0});stale.headers.set('x-library-owner','alice');assert.equal((await handleDraft(stale,env)).status,409);
 assert.equal((await handleDraft(req('bob',{draft:{...draft,page:'bad'},expectedRevision:0}),env)).status,400);
});
