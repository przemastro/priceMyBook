import {documentedFeatures} from './book-edition.js';
import {defectsList} from './domain.js';

const clean=value=>typeof value==='string'?value.replace(/\s+/g,' ').trim():'';
const pln=value=>Number.isFinite(value)?new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'}).format(value):'';

export function listingTitle(book){
 const parts=[clean(book.title),clean(book.author)].filter(Boolean);
 const base=parts.join(' — ')||'Książka';
 const suffix=book.condition?` · stan ${clean(book.condition).toLowerCase()}`:'';
 const limit=75;
 return (base+suffix).length<=limit?base+suffix:(base.slice(0,limit-1)+'…');
}

export function listingDescription(book,price,{photoCount=0}={}){
 const edition=[clean(book.publisher),clean(String(book.year||''))].filter(Boolean).join(', ');
 const defects=defectsList.filter(([key])=>book.defects?.[key]).map(([,label])=>label.toLowerCase());
 const lines=[
  `Sprzedam książkę „${clean(book.title)||'bez tytułu'}”${book.author?` autorstwa ${clean(book.author)}`:''}.`,
  '',
  `Stan: ${clean(book.condition)||'nieokreślony'}.`,
  edition?`Wydanie: ${edition}.`:'',
  book.isbn?`ISBN: ${clean(book.isbn)}.`:'',
  defects.length?`Widoczne wady: ${defects.join(', ')}.`:'Brak zaznaczonych istotnych wad.',
  ...documentedFeatures(book).map(({key,label,evidence})=>`${label}: ${clean(evidence)}${key==='signature'?' (autentyczność niezweryfikowana)':''}.`),
  photoCount>0?'Zdjęcia przedstawiają sprzedawany egzemplarz.':'',
  '',
  Number.isFinite(price)?`Cena: ${pln(price)}.`:'Cena do ustalenia.'
 ];
 return lines.filter((line,index)=>line||lines[index-1]!=='').join('\n').trim();
}

export function listingText(book,price,options){
 return `${listingTitle(book)}\n\n${Number.isFinite(price)?`Cena: ${pln(price)}\n\n`:''}${listingDescription(book,price,options)}`;
}

export function listingPrices(valuation){
 if(!valuation?.hasValue)return [];
 const rows=Array.isArray(valuation.scenarios)&&valuation.scenarios.length?valuation.scenarios:[{key:'balanced',label:'Cena proponowana',price:valuation.recommended}];
 const seen=new Set();
 return rows.filter(row=>Number.isFinite(row.price)&&row.price>=0&&!seen.has(row.price)&&seen.add(row.price)).map(row=>({key:clean(row.key)||String(row.price),label:clean(row.label)||'Wariant',price:row.price,probability:valuation.forecast?.calibrated?row.probability:undefined,saleDays:valuation.forecast?.calibrated?row.saleDays:undefined}));
}

