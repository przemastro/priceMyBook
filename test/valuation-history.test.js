import test from 'node:test';
import assert from 'node:assert/strict';
import {recordValuation,portfolioHistory} from '../src/valuation-history.js';
import {createBookValuation} from '../src/book-valuation.js';
import {demoBook} from '../src/valuation.js';
const at='2026-11-01T12:00:00Z';
const book={...demoBook,id:'history',defects:{}};
const offers=[20,30,40].map((price,i)=>({id:String(i),isbn:book.isbn,price,condition:book.condition,currency:'PLN',kind:'asking',bundle:false,source:'Source '+i,observedAt:at}));
test('history preserves old results, avoids duplicate saves and records collection coverage',()=>{
 const first=recordValuation({...book,valuation:createBookValuation(book,offers,'asking',at)},null,[],at);
 assert.equal(first.valuationHistory.length,1);assert.equal(first.valuationHistory[0].amount,30);
 const same=recordValuation(first,first,[first],at);assert.equal(same.valuationHistory.length,1);
 const rows=offers.map(o=>({...o,price:o.price+10}));
 const second=recordValuation({...first,valuation:createBookValuation(book,rows,'asking',at)},first,[first],'2026-11-02T12:00:00Z');
 assert.deepEqual(second.valuationHistory.map(r=>r.amount),[30,40]);assert.equal(portfolioHistory([second]).at(-1).valued,1);
 const invalid=recordValuation({...second,valuation:null},second,[second],at);assert.equal(invalid.valuationHistory.length,2);
});
