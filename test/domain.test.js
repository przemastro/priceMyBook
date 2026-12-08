import test from 'node:test';
import assert from 'node:assert/strict';
import {validIsbn,isbn13,amount,summarize,parseStored,isTestBook,removeTestBooks} from '../src/domain.js';
test('ISBN validation checks checksum, prefixes and ISBN-10 X',()=>{
 assert.equal(validIsbn('978-0-14-032872-1'),true);
 assert.equal(validIsbn('9780140328722'),false);
 assert.equal(validIsbn('0123456789012'),false);
 assert.equal(validIsbn('080442957X'),true);
 assert.equal(isbn13('0140328726'),'9780140328721');
});
test('unknown price differs from a free book',()=>{assert.equal(amount(''),null);assert.equal(amount('0'),0);assert.equal(amount('12,50'),12.5);assert.ok(Number.isNaN(amount('-1')));});
test('profit and cash balance include different purchases and periods',()=>{
 const b=[{purchasePrice:10,purchaseDate:'2026-09-01',sale:{price:30,cost:5,date:'2026-10-10'}},{purchasePrice:40,purchaseDate:'2026-10-01'}];
 const all=summarize(b);assert.equal(all.profit,15);assert.equal(all.balance,-25);assert.equal(all.heldCost,40);
 const oct=summarize(b,'2026-10');assert.equal(oct.profit,15);assert.equal(oct.balance,-15);
});
test('missing acquisition price or date cannot silently become zero',()=>{
 const b=[{purchasePrice:null,purchaseDate:'2026-10-01',sale:{price:30,cost:5,date:'2026-10-10'}}];
 assert.equal(summarize(b).profit,null);assert.equal(summarize(b).balance,null);
 assert.equal(summarize([{purchasePrice:20,purchaseDate:''}]).balance,null);
 assert.equal(summarize([{purchasePrice:0,purchaseDate:'2026-10-01',sale:{price:30,cost:5,date:'2026-10-10'}}]).profit,25);
});
test('corrupt saved data fails without resetting the collection',()=>{assert.throws(()=>parseStored('{oops'));assert.throws(()=>parseStored('{}'));assert.throws(()=>parseStored('[{"id":"x","title":"Book","purchasePrice":-2}]'));assert.deepEqual(parseStored(null),[]);});
test('cleanup removes only clearly marked test books',()=>{
 const books=[
  {title:'QA 0.4 — porównanie cen'},
  {title:'Import 0.3 — próba'},
  {title:'Test — prawdziwy tytuł',source:'Ręcznie'},
  {title:'Zwykła książka',source:'Demo'},
  {title:'Testamenty',source:'Ręcznie'},
  {title:'Próba ognia',source:'Ręcznie'}
 ];
 assert.equal(isTestBook({title:'Testamenty'}),false);
 assert.deepEqual(removeTestBooks(books).map(book=>book.title),['Test — prawdziwy tytuł','Testamenty','Próba ognia']);
});
