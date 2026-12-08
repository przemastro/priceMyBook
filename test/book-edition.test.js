import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmedEditionKey,editionIdentity} from '../src/book-edition.js';
import {findEditionCandidates} from '../src/edition-catalog.js';
import {exportCsv,importPreview} from '../src/domain.js';
import {valueWithAmazon} from '../src/amazon-valuation.js';
import {listingDescription} from '../src/sale-listing.js';

const book={id:'b',isbn:'',title:'Solaris',author:'Stanisław Lem',publisher:'MON',year:'1961',condition:'Dobry',editionConfirmed:true};
const asOf='2026-11-12T12:00:00Z';
const offer=(id,price)=>({id,price,editionKey:confirmedEditionKey(book),editionEvidence:'Stopka ze zdjęcia oferty, wyd. MON, 1961',source:'Antykwariat '+id,condition:'Dobry',currency:'PLN',bundle:false,observedAt:asOf,kind:'asking'});

test('editions of the same title stay separate in catalog results',async()=>{
 const editions=await findEditionCandidates({title:' Solaris ',author:'Lem'},new AbortController().signal,{
  fetcher:async url=>{
   assert.equal(new URL(url).searchParams.get('q'),'Solaris Lem');
   return Response.json({items:['1961','1968'].map(year=>({id:year,volumeInfo:{
    title:'Solaris',authors:['Stanisław Lem'],publisher:'MON',publishedDate:year
   }}))});
  }
 });
 assert.deepEqual(editions.map(e=>e.year),['1961','1968']);
 assert.notEqual(editionIdentity(editions[0]),editionIdentity(editions[1]));
 assert.equal(confirmedEditionKey(editions[0]),'');
});

test('no-ISBN pricing requires a confirmed edition and evidence on each comparison',()=>{
 const comparisons=[offer('a',10),offer('b',15),offer('c',20),
  {...offer('d',200),editionKey:editionIdentity({...book,year:'1968'})},
  {...offer('e',200),editionEvidence:''}];
 const result=valueWithAmazon(book,comparisons,{asOf});
 assert.equal(result.recommended,15);
 assert.equal(result.accepted.length,3);
 assert.equal(valueWithAmazon({...book,editionConfirmed:false},comparisons,{asOf}).recommended,null);
 assert.equal(valueWithAmazon({...book,year:'1968'},comparisons,{asOf}).recommended,null);
});

test('a possible autograph keeps ordinary offers as reference and survives CSV export',()=>{
 const copy={...book,editionNumber:'1',copyFeatures:{signature:'Podpis na stronie tytułowej'}};
 const comparisons=[10,15,20].map((price,index)=>({...offer(String(index),price),editionKey:confirmedEditionKey(copy)}));
 const result=valueWithAmazon(copy,comparisons,{asOf});
 assert.equal(result.status,'manual-review');
 assert.equal(result.recommended,null);
 assert.equal(result.accepted.length,3);
 const {added:[restored]}=importPreview(exportCsv([copy]),'books.csv');
 assert.equal(confirmedEditionKey(restored),confirmedEditionKey(copy));
 assert.deepEqual(restored.copyFeatures,copy.copyFeatures);
 assert.match(listingDescription(restored,null),/autentyczność niezweryfikowana/);
});
