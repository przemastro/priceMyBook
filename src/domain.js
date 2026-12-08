export function normalizeIsbn(value) {
  return String(value || '').replace(/[\s-]/g, '').toUpperCase();
}
export function validIsbn(value) {
  const s = normalizeIsbn(value);
  if (/^\d{13}$/.test(s)) return /^(978|979)/.test(s) && [...s].reduce((n,c,i)=>n+Number(c)*(i%2?3:1),0)%10===0;
  if (/^\d{9}[\dX]$/.test(s)) return [...s].reduce((n,c,i)=>n+(c==='X'?10:Number(c))*(10-i),0)%11===0;
  return false;
}
export function isbn13(value) {
  const s=normalizeIsbn(value); if(s.length!==10)return s;
  const b='978'+s.slice(0,9); const sum=[...b].reduce((n,c,i)=>n+Number(c)*(i%2?3:1),0);
  return b+(10-sum%10)%10;
}
export function amount(value) {
  if (value==='' || value===null || value===undefined) return null;
  const n=Number(String(value).replace(',','.'));
  return Number.isFinite(n)&&n>=0?Math.round(n*100)/100:NaN;
}
export function summarize(books,month='all') {
  const inPeriod=d=>month==='all'||String(d||'').startsWith(month);
  const sold=books.filter(b=>b.sale&&inPeriod(b.sale.date));
  const revenue=sold.reduce((s,b)=>s+b.sale.price,0);
  const fees=sold.reduce((s,b)=>s+b.sale.cost,0);
  const buy=sold.reduce((s,b)=>s+((b.purchasePrice??0)+(b.purchaseCost??0)),0);
  const purchases=books.filter(b=>b.purchaseDate&&inPeriod(b.purchaseDate));
  const spending=purchases.reduce((s,b)=>s+((b.purchasePrice??0)+(b.purchaseCost??0)),0)+fees;
  const unknownSold=sold.some(b=>b.purchasePrice===null);
  const unknownPurchase=purchases.some(b=>b.purchasePrice===null);
  const unknownDate=books.some(b=>b.purchasePrice!==null&&!b.purchaseDate);
  const held=books.filter(b=>!b.sale&&!b.archived);
  return {revenue,fees,buy,spending,profit:unknownSold?null:revenue-fees-buy,balance:unknownPurchase||unknownDate?null:revenue-spending,sold:sold.length,heldCost:held.some(b=>b.purchasePrice===null)?null:held.reduce((s,b)=>s+b.purchasePrice+(b.purchaseCost??0),0),unknownDate};
}
export function parseStored(raw) {
  if (!raw) return [];
  const data=JSON.parse(raw);
  if(!Array.isArray(data))throw new Error('Nieprawidłowy format księgozbioru.');
  return data.map(b=>{
    if(!b||typeof b.id!=='string'||!b.id.trim()||typeof b.title!=='string'||!b.title.trim())throw new Error('Uszkodzony rekord książki.');
    for(const key of ['author','isbn','publisher','year','collection','condition','notes','source','createdAt'])if(b[key]!=null&&typeof b[key]!=='string')throw new Error('Nieprawidłowe pole książki: '+key);
    if(b.archived!==undefined&&typeof b.archived!=='boolean')throw new Error('Nieprawidłowy status książki.');
    if(b.defects!=null&&(typeof b.defects!=='object'||(!Array.isArray(b.defects)&&Object.values(b.defects).some(v=>typeof v!=='boolean'&&!(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=5)))))throw new Error('Nieprawidłowa lista wad.');
    for(const n of [b.purchasePrice,b.purchaseCost,b.sale?.price,b.sale?.cost])if(n!==null&&n!==undefined&&(!Number.isFinite(n)||n<0))throw new Error('Nieprawidłowa kwota w księgozbiorze.');
    if(b.sale&&(!Number.isFinite(b.sale.price)||!Number.isFinite(b.sale.cost)||!validDate(b.sale.date)))throw new Error('Niepełne dane sprzedaży.');
    if(b.valuation!=null&&(typeof b.valuation!=='object'||!Array.isArray(b.valuation.offers)||!['asking','sold'].includes(b.valuation.kind)))throw new Error('Nieprawidłowe porównania cen.');
    if(b.purchaseDate&&!validDate(b.purchaseDate))throw new Error('Nieprawidłowa data zakupu.');
    return {author:'',isbn:'',publisher:'',year:'',collection:'Moja biblioteka',condition:'Dobry',notes:'',purchaseDate:'',createdAt:'',source:'Import',...b,purchasePrice:b.purchasePrice??null,purchaseCost:b.purchaseCost??0,defects:Array.isArray(b.defects)?Object.fromEntries(b.defects.map(d=>[typeof d==='string'?d:d?.id||d?.key||d?.type||'other',true])):Object.fromEntries(Object.entries(b.defects??{}).map(([key,value])=>[key,!!value])),...(b.defects?{legacyDefects:b.legacyDefects??b.defects}:{})};
  });
}

export const defectsList=[['corners','Zagięte rogi',1],['cover','Przetarcia okładki',1],['spine','Uszkodzony grzbiet',2],['stains','Plamy / zawilgocenie',2],['writing','Notatki i podkreślenia',1],['missing','Brakujące / luźne kartki',3]];
export function suggestedCondition(defects={}){const penalty=defectsList.reduce((sum,[key,,weight])=>sum+(defects[key]?weight:0),0);return ['Jak nowy','Bardzo dobry','Dobry','Przeciętny','Słaby'][Math.min(4,penalty)];}
export function searchText(value){return String(value??'').toLocaleLowerCase('pl').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l');}
export function selectBooks(books,{query='',collection='Wszystkie',status='all',sort='newest'}={}){
 const q=searchText(query.trim());
 return books.filter(b=>(collection==='Kosz'?b.archived:!b.archived)&&(collection==='Wszystkie'||collection==='Kosz'||b.collection===collection)&&(status==='all'||(status==='sold'?!!b.sale:!b.sale))&&searchText([b.title,b.author,b.isbn,b.notes].join(' ')).includes(q)).sort((a,b)=>sort==='title'?a.title.localeCompare(b.title,'pl'):sort==='author'?String(a.author||'').localeCompare(String(b.author||''),'pl'):sort==='price'?(b.purchasePrice??-1)-(a.purchasePrice??-1):String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
}
export function isTestBook(book){
 const title=String(book?.title||'').trim(),source=String(book?.source||'').trim();
 return /^QA(?:\s|$|[—-])/i.test(title)||/^Import\s+0\.3\s*[—-]\s*próba$/i.test(title)||/^(Demo|Dane testowe)$/i.test(source)||book?.valuation?.result?.demo===true||book?.valuation?.demo===true;
}
export function removeTestBooks(books){return books.filter(book=>!isTestBook(book));}
function validDate(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;}
const csvColumns=['id','title','author','isbn','publisher','year','collection','condition','notes','purchasePrice','purchaseCost','purchaseDate','createdAt','archived','sale','defects','valuation','conditionAssessment','editionNumber','editionConfirmed','copyFeatures'];
export function exportCsv(books){return '\ufeff'+[csvColumns,...books.map(b=>csvColumns.map(k=>b[k]===null||b[k]===undefined?'':typeof b[k]==='object'?JSON.stringify(b[k]):String(b[k])))].map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');}
function csvRows(text){
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else if(!quoted&&cell!=='')throw new Error('Niepoprawne cudzysłowy w CSV.');else quoted=!quoted;}else if(c===','&&!quoted){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(Boolean))rows.push(row);row=[];cell='';}else cell+=c;}
 if(quoted)throw new Error('Niezamknięty cudzysłów w CSV.');row.push(cell);if(row.some(Boolean))rows.push(row);return rows;
}
export function importPreview(text,filename,existing=[]){
 let records;
 if(filename.toLowerCase().endsWith('.csv')){
  const [headers,...rows]=csvRows(text.replace(/^\ufeff/,''));if(!headers?.includes('id')||!headers.includes('title'))throw new Error('CSV musi zawierać kolumny id i title.');
  records=rows.map(row=>{if(row.length!==headers.length)throw new Error('Niezgodna liczba kolumn CSV.');const b=Object.fromEntries(headers.map((k,i)=>[k,row[i]]));for(const k of ['purchasePrice','purchaseCost']){const n=amount(b[k]);if(Number.isNaN(n))throw new Error('Niepoprawna kwota CSV.');b[k]=n;}for(const k of ['sale','defects','valuation','conditionAssessment','copyFeatures'])b[k]=b[k]?JSON.parse(b[k]):undefined;b.archived=b.archived==='true';if(headers.includes('editionConfirmed'))b.editionConfirmed=b.editionConfirmed==='true';return b;});
 }else{const parsed=JSON.parse(text);records=Array.isArray(parsed)?parsed:parsed.books;}
 if(!Array.isArray(records))throw new Error('Plik musi zawierać listę książek.');
 const valid=parseStored(JSON.stringify(records));const ids=new Set(existing.map(b=>b.id));let skipped=0;const added=[];
 for(const b of valid){if(ids.has(b.id)){skipped++;continue;}ids.add(b.id);added.push(b);}
 return {added,skipped,total:valid.length};
}
