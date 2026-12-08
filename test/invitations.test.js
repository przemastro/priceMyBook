import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {appAccessError,withAppAccess,isAppOwner} from '../server/app-access.js';
import {handleInvitations,invitationEmail} from '../server/invitations-handler.js';
import {aiUsageForViewer} from '../server/ai-budget.js';
function environment(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../drizzle/0005_goofy_ted_forrester.sql',import.meta.url),'utf8'));
 const wrap=(q,args=[])=>({bind:(...values)=>wrap(q,values),async first(){return sql.prepare(q).get(...args)||null;},async all(){return {results:sql.prepare(q).all(...args)};},async run(){return sql.prepare(q).run(...args);}});
 return {DB:{prepare:wrap},AI_BUDGET_ADMIN_EMAIL:'owner@example.test',APP_INVITES_ENABLED:'true'};
}
const req=(email='owner@example.test',method='GET',body)=>new Request('https://books.test/api/invitations',{method,headers:{'oai-authenticated-user-id':'id-'+email,'oai-authenticated-user-email':email,origin:'https://books.test','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
test('owner adds a normal reader, repeated invites are idempotent, revoke/restore applies to every protected request',async()=>{
 const env=environment(),reader=req('reader@example.test');
 assert.equal((await appAccessError(reader,env)).status,403);
 for(let n=0;n<2;n++)assert.equal((await handleInvitations(req(undefined,'POST',{email:' Reader@example.test '}),env)).status,200);
 assert.equal(await appAccessError(reader,env),null);
 const ownerList=await (await handleInvitations(req(),env)).json();assert.equal(ownerList.items.length,1);assert.equal(ownerList.items[0].email,'reader@example.test');
 assert.deepEqual(await (await handleInvitations(reader,env)).json(),{canManage:false,enabled:true});
 assert.equal((await handleInvitations(req('reader@example.test','POST',{email:'another@example.test'}),env)).status,403);
 assert.equal(isAppOwner(reader,env),false);
 await handleInvitations(req(undefined,'PATCH',{email:'reader@example.test',active:false}),env);assert.equal((await appAccessError(reader,env)).status,403);
 await handleInvitations(req(undefined,'PATCH',{email:'reader@example.test',active:true}),env);assert.equal(await appAccessError(reader,env),null);
});
test('anonymous, uninvited and lookup failures cannot reach protected handlers or spend AI budget',async()=>{
 const env=environment();let calls=0;const handler=()=>{calls++;return Response.json({private:true});};
 const anonymous=new Request('https://books.test/api/assistant');assert.equal((await withAppAccess(anonymous,env,handler)).status,401);
 assert.equal((await withAppAccess(req('stranger@example.test'),env,handler)).status,403);
 const unavailable={...env,DB:{prepare(){throw Error('database unavailable');}}};assert.equal((await withAppAccess(req('stranger@example.test'),unavailable,handler)).status,503);assert.equal(calls,0);
 assert.equal(await appAccessError(req(),unavailable),null);
});
test('invite administration rejects cross-site writes, fake roles, malformed emails and disabled mode',async()=>{
 const env=environment(),cross=req(undefined,'POST',{email:'a@example.test'});cross.headers.set('origin','https://other.test');assert.equal((await handleInvitations(cross,env)).status,403);
 assert.equal((await handleInvitations(req('reader@example.test','POST',{email:'a@example.test',role:'owner'}),env)).status,403);
 for(const value of ['x','a@example.test\nBcc:x@example.test','x'.repeat(255)])assert.throws(()=>invitationEmail(value));
 assert.equal((await handleInvitations(req(undefined,'POST',{email:'reader@example.test'}),{...env,APP_INVITES_ENABLED:'false'})).status,409);
 assert.equal((await handleInvitations(req(undefined,'PATCH',{email:'owner@example.test',active:false}),env)).status,400);
 const headerOnly=new Request('https://books.test/',{headers:{'oai-authenticated-user-email':'owner@example.test'}});assert.equal(isAppOwner(headerOnly,env),false);
});
test('all API entrypoints include the access guard and root page checks access before returning app HTML',()=>{
 const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(item=>item.isDirectory()?walk(dir+'/'+item.name):[dir+'/'+item.name]);
 for(const path of walk(new URL('../app/api',import.meta.url).pathname).filter(path=>path.endsWith('/route.ts'))){const source=readFileSync(path,'utf8');for(const line of source.split('\n').filter(line=>/^export const (GET|POST|PUT|PATCH|DELETE)=/.test(line)))assert.match(line,/withAppAccess\(request,env,/,path);}
 assert.match(readFileSync(new URL('../app/route.ts',import.meta.url),'utf8'),/await appAccessError\(request,env\)/);
});
test('missing activation config never bypasses application membership',async()=>{
 const env=environment();delete env.APP_INVITES_ENABLED;assert.equal((await appAccessError(req('native-platform-guest@example.test'),env)).status,403);assert.equal((await (await handleInvitations(req(),env)).json()).enabled,false);
});

test('existing native viewers keep access, appear in the owner panel, and can be revoked',async()=>{
 const env={...environment(),APP_BOOTSTRAP_VIEWER_EMAILS:JSON.stringify(['reader@example.test'])};
 assert.equal(await appAccessError(req('reader@example.test'),env),null);
 assert.equal((await (await handleInvitations(req(),env)).json()).items[0].email,'reader@example.test');
 await handleInvitations(req(undefined,'PATCH',{email:'reader@example.test',active:false}),env);
 assert.equal((await appAccessError(req('reader@example.test'),env)).status,403);
});
