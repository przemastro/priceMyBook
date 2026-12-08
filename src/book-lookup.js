import {lookupAmazonBook} from './amazon-book.js';
import {isbn13} from './domain.js';
export async function lookupBook(isbn,signal,{fetcher=fetch,amazonLookup=lookupAmazonBook}={}){
  const key=isbn13(isbn);let failure=false;
  try {
    const r=await fetcher('https://openlibrary.org/api/books?bibkeys=ISBN:'+key+'&jscmd=data&format=json',{signal:AbortSignal.any([signal,AbortSignal.timeout(6000)])});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const data=(await r.json())['ISBN:'+key];
    if(data?.title)return {title:data.title,author:(data.authors||[]).map(a=>a.name).join(', '),publisher:(data.publishers||[]).map(p=>p.name).join(', '),year:data.publish_date||'',source:'Open Library'};
  }catch(e){if(signal.aborted)throw e;failure=true;}
  try {
    const r=await fetcher('https://www.googleapis.com/books/v1/volumes?q=isbn:'+key+'&maxResults=1',{signal:AbortSignal.any([signal,AbortSignal.timeout(6000)])});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const item=(await r.json()).items?.[0]?.volumeInfo;
    // Only use a record for the requested edition, never a loose title match.
    if(item?.title&&item.industryIdentifiers?.some(i=>isbn13(i.identifier)===key))return {title:item.title,author:(item.authors||[]).join(', '),publisher:item.publisher||'',year:item.publishedDate||'',source:'Google Books'};
  }catch(e){if(signal.aborted)throw e;failure=true;}
  try{return await amazonLookup(key,{signal});}catch(e){if(signal.aborted)throw e;throw new Error((failure?'Katalogi nie odpowiedziały. ':'Nie znaleziono wydania w katalogach. ')+e.message);}
}
