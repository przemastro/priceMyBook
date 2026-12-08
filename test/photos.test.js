import test from 'node:test';
import assert from 'node:assert/strict';
import {photoPlan,validatePhoto,photoObjectPath} from '../src/photos.js';
test('photo processing preserves proportions and does not enlarge smaller photos',()=>{
 assert.deepEqual(photoPlan(4000,3000),{width:1600,height:1200});
 assert.deepEqual(photoPlan(3000,4000),{width:1200,height:1600});
 assert.deepEqual(photoPlan(480,640),{width:480,height:640});
 assert.throws(()=>photoPlan(0,10));
});
test('unsupported or oversized photos are rejected before replacing stored media',()=>{
 assert.throws(()=>validatePhoto({type:'image/svg+xml',size:100}));
 assert.throws(()=>validatePhoto({type:'image/heic',size:100}));
 assert.throws(()=>validatePhoto({type:'image/jpeg',size:16*1024*1024}));
 assert.doesNotThrow(()=>validatePhoto({type:'image/jpeg',size:4000}));
});
test('cloud photo paths are scoped to the user and book',()=>{
 assert.equal(photoObjectPath('user-1','book-1','front'),'user-1/book-1/front.jpg');
 assert.throws(()=>photoObjectPath('user-1','book-1','unknown'));
});
