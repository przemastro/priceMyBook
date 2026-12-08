import test from 'node:test';
import assert from 'node:assert/strict';
import {amazonPrice,amazonCondition,amazonComparisons,valueWithAmazon} from '../src/amazon-valuation.js';
import {demoBook} from '../src/valuation.js';
const now='2026-10-31T12:00:00Z';
const payload=(offers)=>({isbn:demoBook.isbn,asin:'0123456789',editionVerified:true,observedAt:now,offers});
const row=(price,condition='Used - Good',seller='Seller')=>({price,condition,seller,currency:'PLN'});
const value=offers=>valueWithAmazon(demoBook,amazonComparisons(payload(offers)),{asOf:now});
test('parses Polish prices without treating other currencies or malformed values as PLN',()=>{assert.equal(amazonPrice('1.234,56 zł'),1234.56);assert.equal(amazonPrice('29,99 zł'),29.99);assert.equal(amazonPrice('29.99','PLN'),29.99);for(const [p,c] of [['$30','PLN'],['30','EUR'],['30',null],['free','PLN'],['1,2,3 zł',null]])assert.equal(amazonPrice(p,c),null);});
test('maps explicit conditions and leaves unspecified used states unknown',()=>{assert.equal(amazonCondition('Used - Like New'),'Jak nowy');assert.equal(amazonCondition('Used - Very Good'),'Bardzo dobry');assert.equal(amazonCondition('Used - Acceptable'),'Przeciętny');assert.equal(amazonCondition('Nowa'),'Nowa');assert.equal(amazonCondition('Used'),'Nieznany');});
test('three verified used offers feed the existing valuation engine',()=>{const result=value([row('20 zł','Used - Good','A'),row('30 zł','Used - Good','B'),row('40 zł','Used - Good','C')]);assert.equal(result.status,'ready');assert.equal(result.recommended,30);});
test('single new offer produces an explicitly indicative estimate with a stated discount',()=>{const result=value([row('100 zł','New')]);assert.equal(result.status,'indicative');assert.equal(result.recommended,52.5);assert.match(result.warnings[0],/0,70/);assert.deepEqual(result.saleDays,{low:45,high:120});assert.deepEqual(result.probability,{low:25,high:55});assert.equal(result.forecast.calibrated,false);});
test('duplicate sellers cannot inflate sample size and used references take priority over new',()=>{const result=value([row('40 zł'),row('40 zł'),row('100 zł','New','B')]);assert.equal(result.status,'indicative');assert.equal(result.accepted.length,1);assert.equal(result.recommended,40);});
test('unverified editions, unknown conditions, missing pages, stale data and foreign currencies never produce a price',()=>{assert.equal(amazonComparisons({...payload([row('100 zł','New')]),editionVerified:false}).length,0);assert.equal(value([row('40 zł','Used')]).recommended,null);assert.equal(value([row('40','New','Brak sprzedawcy')]).recommended,null);const offers=amazonComparisons(payload([row('100 zł','New')]));assert.equal(valueWithAmazon({...demoBook,defects:{missing:true}},offers,{asOf:now}).recommended,null);assert.equal(valueWithAmazon(demoBook,offers,{asOf:'2027-05-01'}).recommended,null);assert.equal(valueWithAmazon({...demoBook,isbn:'9788308038327'},offers,{asOf:now}).recommended,null);assert.equal(value([ {...row('100','New'),currency:'EUR'}]).recommended,null);});

test('manual new copy is a separate retail reference, not a good-condition used offer',()=>{
 const book={...demoBook,condition:'Bardzo dobry'};
 const offer={id:'allegro-new',source:'Allegro',condition:'Nowa',price:19.90,isbn:book.isbn,currency:'PLN',kind:'asking',bundle:false,observedAt:now,url:'https://allegro.pl/oferta/example'};
 const result=valueWithAmazon(book,[offer],{asOf:now});
 assert.equal(result.status,'indicative');assert.equal(result.recommended,12.54);
 assert.equal(result.accepted[0].condition,'Nowa');assert.equal(result.accepted[0].price,19.90);
 assert.equal(result.confidence,'Niska');assert.match(result.warnings[0],/roboczym założeniem/);
 for(const change of [{isbn:'9788308038327'},{currency:'EUR'},{observedAt:'2026-01-01'},{kind:'sold'},{bundle:true},{price:0}])assert.equal(valueWithAmazon(book,[{...offer,...change}],{asOf:now}).recommended,null);
 assert.equal(valueWithAmazon({...book,defects:{missing:true}},[offer],{asOf:now}).status,'manual-review');
});
test('new retail quotes do not blend into a sufficient used comparison sample',()=>{
 const offers=amazonComparisons(payload([row('20 zł','Used - Good','A'),row('30 zł','Used - Good','B'),row('40 zł','Used - Good','C')]));
 offers.push({id:'new-manual',source:'Allegro',condition:'Nowa',price:10,isbn:demoBook.isbn,currency:'PLN',kind:'asking',bundle:false,observedAt:now});
 const result=valueWithAmazon(demoBook,offers,{asOf:now});
 assert.equal(result.status,'ready');assert.equal(result.recommended,30);assert.equal(result.accepted.length,3);
});
test('duplicate manual retail links cannot increase evidence count',()=>{
 const offer={id:'new-1',source:'Allegro',condition:'Nowa',price:20,isbn:demoBook.isbn,currency:'PLN',kind:'asking',bundle:false,observedAt:now,url:'https://example.test/book?id=1'};
 const result=valueWithAmazon(demoBook,[offer,{...offer,id:'new-2',price:90,url:offer.url+'&utm_source=test'}],{asOf:now});
 assert.equal(result.accepted.length,1);assert.equal(result.recommended,10.5);
});
