import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleLibrary,handleLibraryPhotos} from '../server/library-handler.js';
import {handleLibraryMigration} from '../server/library-migration.js';
function environment(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../drizzle/0001_handy_doctor_spectrum.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../drizzle/0004_loving_lady_vermin.sql',import.meta.url),'utf8'));
 const wrap=(statement,params=[])=>({bind:(...values)=>wrap(statement,values),async run(){const result=sql.prepare(statement).run(...params);return {meta:{changes:Number(result.changes)}};},async first(){return sql.prepare(statement).get(...params)||null;},async all(){return {results:sql.prepare(statement).all(...params)};}});
 const DB={prepare:wrap,async batch(statements){sql.exec('BEGIN');try{const results=[];for(const statement of statements)results.push(await statement.run());sql.exec('COMMIT');return results;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const objects=new Map();const BUCKET={async put(key,bytes,options){objects.set(key,{body:bytes,...options});},async get(key){return objects.get(key);}};
 return {DB,BUCKET};
}
function request(owner='alice',method='GET',data,path='/api/library'){
 const headers={'oai-authenticated-user-id':owner,'oai-authenticated-user-email':owner+'@example.test',origin:'https://books.test'};
 let body;if(data instanceof FormData)body=data;else if(data!==undefined){headers['content-type']='application/json';body=JSON.stringify(data);}
 return new Request('https://books.test'+path,{method,headers,body});
}
const book={id:'same-book-id',title:'Solaris',notes:'private'};
test('anonymous and cross-site writes fail before accessing private data',async()=>{
 const env=environment();assert.equal((await handleLibrary(new Request('https://books.test/api/library'),env)).status,401);
 const req=request('alice','PUT',{book});req.headers.set('origin','https://other.test');assert.equal((await handleLibrary(req,env)).status,403);
});
test('books are scoped by ChatGPT identity, including identical book IDs and forged owner fields',async()=>{
 const env=environment();assert.equal((await handleLibrary(request('alice','PUT',{book,owner:'bob'}),env)).status,200);
 assert.deepEqual((await (await handleLibrary(request('bob'),env)).json()).books,[]);
 await handleLibrary(request('bob','PUT',{book:{...book,title:'Cyberiada'}}),env);
 assert.equal((await (await handleLibrary(request(),env)).json()).books[0].title,'Solaris');
 assert.equal((await (await handleLibrary(request('bob'),env)).json()).books[0].title,'Cyberiada');
});
test('migration is repeatable and never overwrites books already edited on ChatGPT',async()=>{
 const env=environment();await handleLibrary(request('alice','PUT',{book}),env);
 for(let n=0;n<2;n++){
  const r=await handleLibrary(request('alice','POST',{books:[{...book,title:'Old title'},{id:'new',title:'New book'}]}),env);assert.equal(r.status,200);assert.equal((await r.json()).added,n===0?1:0);
 }
 const data=await (await handleLibrary(request(),env)).json();assert.equal(data.books.length,2);assert.equal(data.books.find(b=>b.id===book.id).title,'Solaris');
});
test('photo upload, read, hiding, and cross-user isolation use server identity',async()=>{
 const env=environment(),path='/api/library/photos?bookId=draft-book&slot=front';
 const form=new FormData();form.set('metadata',JSON.stringify({width:20,height:30}));form.set('photo',new Blob([new Uint8Array([255,216,255,224,1,2,3])],{type:'image/jpeg'}),'photo.jpg');
 assert.equal((await handleLibraryPhotos(request('alice','PUT',form,path),env)).status,200);
 const r=await handleLibraryPhotos(request('alice','GET',undefined,path),env);assert.equal(r.headers.get('content-type'),'image/jpeg');assert.equal((await r.arrayBuffer()).byteLength,7);
 assert.equal((await handleLibraryPhotos(request('bob','GET',undefined,path),env)).status,404);
 const hidden=new FormData();hidden.set('metadata',JSON.stringify({width:20,height:30,removed:true}));assert.equal((await handleLibraryPhotos(request('alice','PUT',hidden,path),env)).status,200);
 const rows=await (await handleLibraryPhotos(request('alice','GET',undefined,'/api/library/photos?bookId=draft-book'),env)).json();assert.equal(rows.photos[0].removed,1);
});
test('invalid images cannot replace an existing photo',async()=>{
 const env=environment(),form=new FormData();form.set('metadata',JSON.stringify({width:20,height:30}));form.set('photo',new Blob(['<html>not an image</html>'],{type:'image/jpeg'}),'fake.jpg');
 assert.equal((await handleLibraryPhotos(request('alice','PUT',form,'/api/library/photos?bookId=x&slot=front'),env)).status,400);
});
test('legacy migration requires both a valid legacy session and matching verified account email',async()=>{
 const env=environment(),req=()=>request('alice','POST',{token:'a-valid-looking-token-for-test'},'/api/library/migrate');
 let accessed=false;
 const r=await handleLibraryMigration(req(),env,{source:async()=>({user:{id:'legacy',email:'bob@example.test'},client:{from(){accessed=true;}}})});
 assert.equal(r.status,409);assert.equal(accessed,false);
 const denied=await handleLibraryMigration(new Request('https://books.test/api/library/migrate',{method:'POST'}),env,{source:async()=>{throw Error('should not execute');}});assert.equal(denied.status,401);
});
test('legacy copy preserves new edits and validates old account ownership on every query',async()=>{
 const env=environment();await handleLibrary(request('alice','PUT',{book}),env);
 const filters=[];const client={from(table){const chain={select(){return chain;},eq(k,v){filters.push([table,k,v]);return chain;},order(){return chain;},async range(){return {data:[{id:book.id,title:'Old title',details:book},{id:'legacy-new',title:'Copied',details:{}}]};},then(resolve){resolve({data:[]});}};return chain;}};
 const r=await handleLibraryMigration(request('alice','POST',{token:'a-valid-looking-token-for-test'},'/api/library/migrate'),env,{source:async()=>({user:{id:'legacy-id',email:'alice@example.test'},client})});
 assert.equal(r.status,200);assert.equal((await r.json()).added,1);assert.ok(filters.some(([table,k,v])=>table==='books'&&k==='user_id'&&v==='legacy-id'));
 const result=await (await handleLibrary(request(),env)).json();assert.equal(result.books.find(b=>b.id===book.id).title,'Solaris');
});

test('stale tabs cannot write or read another account after a session switch',async()=>{
 const env=environment();const req=request('bob','PUT',{book});req.headers.set('x-library-owner','alice');
 assert.equal((await handleLibrary(req,env)).status,409);
 assert.deepEqual((await (await handleLibrary(request('bob'),env)).json()).books,[]);
 const get=request('bob');get.headers.set('x-library-owner','alice');assert.equal((await handleLibrary(get,env)).status,409);
});
