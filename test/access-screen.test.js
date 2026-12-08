import test from 'node:test';
import assert from 'node:assert/strict';
import {readLibraryResponse,accessStateForError} from '../src/library-response.js';
test('JSON auth failures preserve status for signed-out versus uninvited screens',async()=>{
 for(const [status,state] of [[401,'signedOut'],[403,'denied'],[503,'unavailable']]){
  await assert.rejects(readLibraryResponse(Response.json({error:'Access message'},{status})),error=>{assert.equal(error.status,status);assert.equal(accessStateForError(error),state);return true;});
 }
});
test('HTML sign-in responses offer login and transport errors keep retry available',async()=>{
 await assert.rejects(readLibraryResponse(new Response('<html>sign in</html>',{headers:{'Content-Type':'text/html'}})),error=>accessStateForError(error)==='signedOut');
 assert.equal(accessStateForError(new TypeError('Failed to fetch')),'unavailable');
});
test('valid library data remains unchanged',async()=>{
 const data={user:{id:'reader'},books:[{id:'1',title:'Solaris'}]};assert.deepEqual(await readLibraryResponse(Response.json(data)),data);
});
