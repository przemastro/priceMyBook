import {amazonApi} from './amazon-api.js';
import {validIsbn,isbn13} from './domain.js';
export async function lookupAmazonBook(isbn,{signal,api=amazonApi}={}){
 if(!validIsbn(isbn))throw new Error('Nieprawidłowy ISBN.');
 const normalized=isbn13(isbn);
 const call=async(path,data)=>{signal?.throwIfAborted();const result=await api(path,data,{signal});signal?.throwIfAborted();return result;};
 const status=await call('status');
 if(!status.enabled)throw new Error('Amazon nie jest połączony. Skonfiguruj go w zakładce Konto.');
 const result=await call('lookup',{isbn:normalized});
 const candidate=result.candidates?.[0];
 if(!candidate)throw new Error('Amazon.pl nie znalazł tego wydania.');
 const payload=await call('metadata',{isbn:normalized,asin:candidate.asin});
 if(!payload.editionVerified||payload.isbn!==normalized||payload.book?.isbn!==normalized||!payload.book?.title)throw new Error('Nie potwierdzono danych tego wydania w Amazon.pl.');
 return payload.book;
}
