import {validIsbn,isbn13} from './domain.js';
import {confirmedEditionKey,documentedFeatures} from './book-edition.js';
import {saleForecast} from './sale-forecast.js';

// Prototype assumptions, not fitted market coefficients. Keep versioned for reproducibility.
export const ENGINE_VERSION='0.3.0';
export const CONDITION_FACTORS={'Jak nowy':1,'Bardzo dobry':.9,'Dobry':.75,'Przeciętny':.55,'Słaby':.3};
const DAY=86400000;
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
function quantile(sorted,q){const p=(sorted.length-1)*q,l=Math.floor(p);return sorted[l]+(sorted[Math.ceil(p)]-sorted[l])*(p-l);}
export function valuationFingerprint(book){
 const edition=confirmedEditionKey(book),features=documentedFeatures(book).map(({key})=>key);
 const fields=[book.isbn?isbn13(book.isbn):'',book.condition,!!book.defects?.missing];
 return JSON.stringify(edition||features.length?[...fields,edition,features]:fields);
}
export function valueBook(book,offers,{asOf=new Date().toISOString(),kind='asking',demo=false}={}){
 const now=Date.parse(asOf);
 if(!Number.isFinite(now))throw new Error('Nieprawidłowa data wyceny.');
 if(!['asking','sold'].includes(kind))throw new Error('Nieznany rodzaj porównania.');
 const result={engineVersion:ENGINE_VERSION,asOf,kind,demo,currency:'PLN',fingerprint:valuationFingerprint(book),accepted:[],rejected:[],status:'insufficient',recommended:null,range:null,scenarios:[],confidence:'Niska',probability:null,saleDays:null,warnings:[]};
 const isbn=validIsbn(book.isbn)?isbn13(book.isbn):'';
 const edition=confirmedEditionKey(book);
 if(!isbn&&!edition){result.message='Uzupełnij ISBN lub potwierdź wydanie na podstawie danych z książki.';return result;}
 if(!Object.hasOwn(CONDITION_FACTORS,book.condition)){result.message='Uzupełnij ocenę stanu egzemplarza.';return result;}
 if(book.defects?.missing){result.status='manual-review';result.message='Brakujące lub luźne kartki wymagają indywidualnej oceny. Zwykłe oferty kompletnych książek nie wystarczą.';return result;}
 const seenIds=new Set(),seenUrls=new Set();
 for(const raw of offers??[]){
  const offer=raw??{};let reason='';const observed=Date.parse(offer.observedAt);const age=(now-observed)/DAY;let url='';
  if(offer.url){try{const u=new URL(offer.url);if(!['https:','http:'].includes(u.protocol))throw new Error();u.hash='';for(const key of [...u.searchParams.keys()])if(key.startsWith('utm_')||['fbclid','gclid'].includes(key))u.searchParams.delete(key);u.searchParams.sort();url=u.toString().replace(/\/$/,'');}catch{reason='Nieprawidłowy adres oferty';}}
  if(!reason){
   const matches=isbn?validIsbn(offer.isbn)&&isbn13(offer.isbn)===isbn
    :offer.editionKey===edition&&typeof offer.editionEvidence==='string'&&!!offer.editionEvidence.trim();
   if(!matches)reason=isbn?'Inne lub niepotwierdzone wydanie (ISBN)':'Brak potwierdzenia zgodności wydania';
   else if(offer.kind!==kind)reason=kind==='asking'?'Transakcja — poza porównaniem ofert':'Oferta wystawiona — poza porównaniem transakcji';
   else if(offer.currency!=='PLN')reason='Inna waluta';
   else if(typeof offer.price!=='number'||!Number.isFinite(offer.price)||offer.price<.01||offer.price>1e9)reason='Nieprawidłowa cena książki';
   else if(offer.bundle!==false)reason='Zestaw lub niepotwierdzony pojedynczy egzemplarz';
   else if(!Object.hasOwn(CONDITION_FACTORS,offer.condition))reason='Nieznany stan / nowy egzemplarz';
   else if(typeof offer.source!=='string'||!offer.source.trim())reason='Brak źródła';
   else if(!Number.isFinite(observed)||age< -1||age>90)reason='Brak aktualnej daty (maks. 90 dni)';
   else if(typeof offer.id!=='string'||!offer.id.trim())reason='Brak identyfikatora oferty';
   else if(seenIds.has(offer.id)||(url&&seenUrls.has(url)))reason='Duplikat oferty';
  }
  if(reason){result.rejected.push({id:offer.id??'',source:typeof offer.source==='string'?offer.source:'',reason,price:Number.isFinite(offer.price)?offer.price:null});continue;}
  seenIds.add(offer.id);if(url)seenUrls.add(url);
  result.accepted.push({...offer,ageDays:Math.max(0,Math.floor(age)),adjustedPrice:round(offer.price*CONDITION_FACTORS[book.condition]/CONDITION_FACTORS[offer.condition])});
 }
 // Robust median absolute deviation; when MAD=0 use a 50% median band.
 if(result.accepted.length>=5){
  const sorted=result.accepted.map(o=>o.adjustedPrice).sort((a,b)=>a-b),median=quantile(sorted,.5);
  const mad=quantile(sorted.map(v=>Math.abs(v-median)).sort((a,b)=>a-b),.5),limit=mad===0?median*.5:3*1.4826*mad;
  result.accepted=result.accepted.filter(o=>{if(Math.abs(o.adjustedPrice-median)<=limit)return true;result.rejected.push({id:o.id,source:o.source,price:o.price,reason:'Cena skrajna względem próby (reguła MAD)'});return false;});
 }
 if(documentedFeatures(book).length){
  result.status='manual-review';
  result.message='Cechy tego egzemplarza wymagają indywidualnej oceny. Poniższe pozycje są punktem odniesienia dla wydania.';
  return result;
 }
 if(result.accepted.length<3){result.message='Za mało porównywalnych danych. Potrzebne są co najmniej 3 aktualne, unikalne pozycje tego wydania.';return result;}
 const prices=result.accepted.map(o=>o.adjustedPrice).sort((a,b)=>a-b),median=quantile(prices,.5),low=quantile(prices,.25),high=quantile(prices,.75);
 result.status='ready';result.recommended=round(median);result.range={low:round(low),high:round(high)};
 result.sourceCount=new Set(result.accepted.map(o=>o.source.trim().toLocaleLowerCase('pl'))).size;
 const spread=(high-low)/median;
 result.confidence=result.accepted.length>=8&&result.sourceCount>=2&&spread<=.35?'Umiarkowana':'Niska';
 result.forecast=saleForecast({prices,recommended:result.recommended,confidence:result.confidence,kind});result.scenarios=result.forecast.strategies;result.probability=result.forecast.probability;result.saleDays=result.forecast.saleDays;
 result.warnings=[kind==='asking'?'Ceny wystawienia nie potwierdzają ceny ani możliwości sprzedaży.':'Dane transakcji podane przez użytkownika nie zostały zweryfikowane zewnętrznie.','Korekta stanu i prognoza sprzedaży są roboczymi regułami bez kalibracji na polskich transakcjach.','Kwoty dotyczą samej książki, bez dostawy, prowizji i podatków.'];
 if(spread>.35)result.warnings.push('Duży rozrzut cen: porównanie wymaga ostrożności.');
 if(demo)result.warnings.unshift('Wszystkie pozycje są fikcyjne. To demonstracja algorytmu, a nie wycena rynkowa.');
 return result;
}
export const demoBook={id:'valuation-demo',title:'Przykładowy egzemplarz',author:'Dane syntetyczne',isbn:'9780140328721',condition:'Dobry',defects:{}};
export function demoOffers(asOf=new Date().toISOString()){
 const prices=[24,26,27,28,29,30,32,34,260];
 return prices.map((price,i)=>({id:'demo-'+i,isbn:demoBook.isbn,price,condition:'Dobry',currency:'PLN',kind:'asking',bundle:false,source:'Źródło testowe '+(i%3+1),observedAt:asOf})).concat([{id:'demo-other',isbn:'9788308038327',price:12,condition:'Dobry',currency:'PLN',kind:'asking',bundle:false,source:'Inne wydanie — test',observedAt:asOf}]);
}
