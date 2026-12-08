import {validIsbn} from './domain.js';
import {valueBook,CONDITION_FACTORS} from './valuation.js';
import {saleForecast} from './sale-forecast.js';
// Prototype reference discount, not fitted to completed sales.
export const NEW_BOOK_FACTOR=.7;
export function amazonPrice(value,currency){
 if(currency&&currency.toUpperCase()!=='PLN')return null;
 if(typeof value==='number')return currency?.toUpperCase()==='PLN'&&Number.isFinite(value)&&value>0?value:null;
 if(typeof value!=='string'||/[$€£]|USD|EUR|GBP/i.test(value)||(!currency&&!/PLN|zł/i.test(value)))return null;
 let s=value.replace(/PLN|zł/gi,'').replace(/[\s\u00a0\u202f]/g,'');
 if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');
 if(!/^\d+(\.\d{1,2})?$/.test(s))return null;
 const n=Number(s);return n>0&&n<=1e9?n:null;
}
export function amazonCondition(value){
 const s=String(value??'').toLowerCase().replace(/[_–—-]/g,' ').replace(/\s+/g,' ').trim();
 if(/like new|jak now|jak nowa/.test(s))return 'Jak nowy';
 if(/very good|bardzo dobr/.test(s))return 'Bardzo dobry';
 if(/acceptable|akceptowal|przeciętn/.test(s))return 'Przeciętny';
 if(/\bgood\b|\bdobr/.test(s))return 'Dobry';
 if(/\bnew\b|\bnow[ay e]\b/.test(s)&&!/used|używan|renew/.test(s))return 'Nowa';
 return 'Nieznany';
}
export function amazonComparisons(payload){
 if(!payload?.editionVerified)return [];
 const observedAt=payload.observedAt||new Date(Number(payload.expiresAt)-6*3600000).toISOString();
 return (payload.offers??[]).map(o=>{const condition=amazonCondition(o.condition);return {id:`amazon:${payload.asin}:${o.seller}:${condition}`,isbn:payload.isbn,price:amazonPrice(o.price,o.currency),currency:'PLN',kind:'asking',bundle:false,condition,source:`Amazon.pl · ${o.seller}`,observedAt,provider:'amazon',...(/^[A-Z0-9]{10}$/.test(payload.asin)?{productUrl:'https://www.amazon.pl/dp/'+payload.asin}:{}),reference:condition==='Nowa'?'new':'used',seller:o.seller,originalCondition:o.condition};});
}
export function valueWithAmazon(book,offers,options={}){
 const base=valueBook(book,offers,options);
 if(base.status==='ready'){base.sourceCount=new Set(base.accepted.map(o=>o.provider==='amazon'?'Amazon.pl':o.source.trim().toLocaleLowerCase('pl'))).size;if(base.sourceCount<2)base.confidence='Niska';}
 if(base.status==='ready'||base.status==='manual-review'||!CONDITION_FACTORS[book.condition]||!validIsbn(book.isbn)||options.kind==='sold')return base;
 const now=Date.parse(base.asOf),seen=new Set(),seenUrls=new Set();
 const usable=(offers??[]).filter(o=>{if((o.provider!=='amazon'&&o.condition!=='Nowa')||(o.provider==='amazon'&&(!o.seller||o.seller==='Brak sprzedawcy'))||seen.has(o.id))return false;
 const check=valueBook(book,[{...o,condition:o.condition==='Nowa'?'Jak nowy':o.condition}],options);
 if(!check.accepted.length||now-Date.parse(o.observedAt)>90*86400000)return false;let url='';if(o.url){const u=new URL(o.url);u.hash='';for(const key of [...u.searchParams.keys()])if(key.startsWith('utm_')||['fbclid','gclid'].includes(key))u.searchParams.delete(key);u.searchParams.sort();url=u.toString().replace(/\/$/,'');if(seenUrls.has(url))return false;}seen.add(o.id);if(url)seenUrls.add(url);return true;});
 // Prefer used comparisons; use new retail prices only when no used prices qualify.
 const used=usable.filter(o=>o.condition!=='Nowa'),refs=used.length?used:usable.filter(o=>o.condition==='Nowa');
 if(!refs.length||(!used.length&&base.accepted.length))return base;
 const prices=refs.map(o=>o.price*CONDITION_FACTORS[book.condition]*(o.condition==='Nowa'?NEW_BOOK_FACTOR:1/CONDITION_FACTORS[o.condition])).sort((a,b)=>a-b);
 const median=prices.length%2?prices[(prices.length-1)/2]:(prices[prices.length/2-1]+prices[prices.length/2])/2;
 const round=n=>Math.round(n*100)/100;
 const recommended=round(median),forecast=saleForecast({prices,recommended,confidence:'Niska',indicative:true,kind:'asking'});
 return {...base,status:'indicative',engineVersion:'0.3.1',recommended,range:{low:round(prices[0]),high:round(prices.at(-1))},forecast,scenarios:forecast.strategies,probability:forecast.probability,saleDays:forecast.saleDays,sourceCount:new Set(refs.map(o=>o.provider==='amazon'?'Amazon.pl':o.source.trim().toLocaleLowerCase('pl'))).size,accepted:refs.map(o=>({...o,adjustedPrice:round(o.price*CONDITION_FACTORS[book.condition]*(o.condition==='Nowa'?NEW_BOOK_FACTOR:1/CONDITION_FACTORS[o.condition]))})),rejected:base.rejected.filter(o=>!refs.some(r=>r.id===o.id)),warnings:[used.length?'Mniej niż 3 porównywalne oferty używanych książek. To wstępny szacunek o niskiej pewności.':'Podstawa: ceny nowych książek × 0,70 × współczynnik stanu. Upust 30% jest roboczym założeniem, nie wynikiem analizy transakcji.','Ceny ofertowe nie potwierdzają wartości na całym polskim rynku ani ceny sprzedaży.','Prognoza sprzedaży jest szeroką heurystyką; brakuje historii zakończonych transakcji i popytu.','Cena samej książki, bez dostawy.']};
}
