import test from 'node:test';
import assert from 'node:assert/strict';
import {listingDescription,listingPrices,listingText,listingTitle} from '../src/sale-listing.js';

const book={id:'b1',title:'Solaris',author:'Stanisław Lem',publisher:'Wydawnictwo Literackie',year:'2021',isbn:'9788308075773',condition:'Bardzo dobry',defects:{corners:true}};

test('listing is built only from saved book data and chosen price',()=>{
 assert.equal(listingTitle(book),'Solaris — Stanisław Lem · stan bardzo dobry');
 const description=listingDescription(book,32);
 assert.match(description,/Wydawnictwo Literackie, 2021/);
 assert.match(description,/ISBN: 9788308075773/);
 assert.match(description,/Cena: 32,00/);
 assert.match(listingText(book,32),/^Solaris/);
});

test('listing never invents a price and removes duplicate strategies',()=>{
 assert.match(listingDescription({...book,isbn:'',defects:{}},null),/Cena do ustalenia/);
 const prices=listingPrices({hasValue:true,recommended:30,scenarios:[{key:'fast',label:'Szybko',price:25},{key:'copy',label:'Duplikat',price:25},{key:'balanced',label:'Optymalnie',price:30}]});
 assert.deepEqual(prices.map(item=>item.price),[25,30]);
 assert.deepEqual(listingPrices(null),[]);
});

test('photo statement is included only when actual photos are available',()=>{
 assert.doesNotMatch(listingDescription(book,32),/Zdjęcia przedstawiają/);
 assert.doesNotMatch(listingText(book,32,{photoCount:0}),/Zdjęcia przedstawiają/);
 assert.match(listingDescription(book,32,{photoCount:1}),/Zdjęcia przedstawiają sprzedawany egzemplarz/);
});
