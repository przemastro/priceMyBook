import {bookValuation,collectionValuation} from './book-valuation.js';
export function historyFor(book){
 const rows=Array.isArray(book.valuationHistory)?book.valuationHistory:[];
 return rows.filter(row=>Number.isFinite(row.amount)&&row.amount>=0&&Number.isFinite(Date.parse(row.at))).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}
export function recordValuation(book,previous,books,at=new Date().toISOString()){
 const rows=historyFor(previous||{}),result=bookValuation(book,at);
 if(!result?.hasValue||result.demo)return {...book,valuationHistory:rows};
 const last=rows.at(-1),signature=JSON.stringify([book.isbn,book.condition,book.valuation?.offers,result.recommended]);
 if(last?.signature===signature)return {...book,valuationHistory:rows};
 const portfolio=collectionValuation(books.some(b=>b.id===book.id)?books.map(b=>b.id===book.id?book:b):[...books,book],at);
 return {...book,valuationHistory:[...rows,{at,amount:result.recommended,low:result.range?.low,high:result.range?.high,condition:book.condition,isbn:book.isbn,confidence:result.confidence,status:result.status,sources:[...new Set(result.accepted.map(o=>o.source))],signature,portfolio}].slice(-200)};
}
export function portfolioHistory(books){
 return books.flatMap(book=>historyFor(book).filter(row=>row.portfolio).map(row=>({at:row.at,amount:row.portfolio.total,valued:row.portfolio.valued,held:row.portfolio.held}))).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)).slice(-200);
}
