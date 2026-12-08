import {amazonApi} from './amazon-api.js';
import {amazonComparisons} from './amazon-valuation.js';
import {validIsbn,isbn13} from './domain.js';
// One bounded sequence. Never automatically retry errors or walk all search results.
export async function loadAmazonMarket(isbn,{signal,api=amazonApi,onPhase=()=>{},onCandidates=()=>{},asin}={}){
 if(!validIsbn(isbn))throw new Error('Uzupełnij poprawny ISBN, aby pobrać wycenę.');
 const call=async(path,data)=>{signal?.throwIfAborted();const result=await api(path,data,{signal});signal?.throwIfAborted();return result;};
 const normalized=isbn13(isbn);
 onPhase('Sprawdzam połączenie z Amazon.pl…');
 const status=await call('status');
 if(!status.enabled)throw new Error('Połącz Amazon w zakładce Konto, aby włączyć automatyczną wycenę. Książkę możesz zapisać bez wyceny.');
 if(!asin){onPhase('Szukam wydania w Amazon.pl…');const search=await call('lookup',{isbn:normalized});onCandidates(search.candidates);if(!search.candidates.length)throw new Error('Amazon.pl nie znalazł tego wydania. Możesz zapisać książkę bez wyceny.');asin=search.candidates[0].asin;}
 onPhase('Potwierdzam ISBN i pobieram ceny…');
 const payload=await call('offers',{isbn:normalized,asin});
 if(!payload.editionVerified||payload.isbn!==normalized)throw new Error('Nie potwierdzono zgodności ISBN. Ceny nie zostały przypisane do książki.');
 return amazonComparisons(payload);
}
