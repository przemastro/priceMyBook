import {valueWithAmazon} from './amazon-valuation.js';
import {valuationFingerprint} from './valuation.js';

export function createBookValuation(book,offers,kind='asking',asOf=new Date().toISOString()){
 const result=valueWithAmazon(book,offers,{kind,asOf});
 return {version:2,kind,offers,result:['ready','indicative'].includes(result.status)?result:null,fingerprint:valuationFingerprint(book),savedAt:asOf,sources:[...new Set(offers.map(o=>o.source).filter(Boolean))]};
}
export function bookValuation(book,asOf=new Date().toISOString()){
 const saved=book.valuation;
 if(!saved||saved.kind!=='asking'||saved.result?.demo)return null;
 // Recompute from source observations, never trust a saved amount after edits or ageing.
 const result=valueWithAmazon(book,saved.offers,{kind:'asking',asOf});
 const dates=result.accepted.map(o=>Date.parse(o.observedAt)).filter(Number.isFinite);
 const observedAt=dates.length?new Date(Math.min(...dates)).toISOString():null;
 return {...result,observedAt,savedAt:saved.savedAt,hasValue:['ready','indicative'].includes(result.status)&&Number.isFinite(result.recommended)};
}
export function collectionValuation(books,asOf=new Date().toISOString()){
 const held=books.filter(b=>!b.archived&&!b.sale);let total=0,valued=0,indicative=0;
 for(const book of held){const result=bookValuation(book,asOf);if(result?.hasValue){total+=result.recommended;valued++;if(result.status==='indicative')indicative++;}}
 return {total:Math.round(total*100)/100,valued,held:held.length,missing:held.length-valued,indicative};
}
