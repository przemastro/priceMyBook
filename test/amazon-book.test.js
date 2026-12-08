import test from 'node:test';
import assert from 'node:assert/strict';
import {lookupAmazonBook} from '../src/amazon-book.js';
import {lookupBook} from '../src/book-lookup.js';
const isbn='9788394122911';
test('Amazon metadata requires matching ISBN and never requests offers',async()=>{
 const calls=[];const book={isbn,title:'Książka',author:'Autor'};
 const api=async(path)=>{calls.push(path);return path==='status'?{enabled:true}:path==='lookup'?{candidates:[{asin:'0123456789'}]}:{isbn,editionVerified:true,book};};
 assert.deepEqual(await lookupAmazonBook(isbn,{api}),book);
 assert.deepEqual(calls,['status','lookup','metadata']);
 await assert.rejects(()=>lookupAmazonBook(isbn,{api:async path=>path==='metadata'?{isbn:'9780140328721',editionVerified:true,book}:api(path)}),/Nie potwierdzono/);
});
test('disabled Amazon and missing candidates stop before fetching details',async()=>{
 const calls=[];
 await assert.rejects(()=>lookupAmazonBook(isbn,{api:async path=>{calls.push(path);return {enabled:false};}}),/nie jest połączony/);
 assert.deepEqual(calls,['status']);
 await assert.rejects(()=>lookupAmazonBook(isbn,{api:async path=>path==='status'?{enabled:true}:{candidates:[]}}),/nie znalazł/);
});
test('catalog result avoids Amazon; missing catalog data triggers fallback',async()=>{
 const signal=new AbortController().signal;let calls=0;
 const amazonLookup=async()=>{calls++;return {title:'Amazon result',isbn};};
 const result=await lookupBook(isbn,signal,{fetcher:async()=>Response.json({['ISBN:'+isbn]:{title:'Catalog result'}}),amazonLookup});
 assert.equal(result.title,'Catalog result');assert.equal(calls,0);
 assert.equal((await lookupBook(isbn,signal,{fetcher:async()=>Response.json({}),amazonLookup})).title,'Amazon result');assert.equal(calls,1);
});
test('cancellation prevents catalog failure from launching Amazon',async()=>{
 const controller=new AbortController();controller.abort();let calls=0;
 await assert.rejects(()=>lookupBook(isbn,controller.signal,{fetcher:async()=>{controller.signal.throwIfAborted();},amazonLookup:async()=>{calls++;}}));
 assert.equal(calls,0);
});
