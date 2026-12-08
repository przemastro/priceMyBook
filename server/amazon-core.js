import {validIsbn,isbn13} from '../src/domain.js';
export const HOST='real-time-amazon-data.p.rapidapi.com';
export const UPSTREAM_TIMEOUT_MS=60000;
function transportError(error,signal){
 const timedOut=signal.aborted||error?.name==='TimeoutError'||error?.name==='AbortError';
 return new ApiError(timedOut?504:502,timedOut?'upstream_timeout':'upstream_network',timedOut?'RapidAPI nie odpowiedziało w ciągu 60 sekund. Spróbuj ponownie później. Próba została wliczona do limitu.':'Serwer nie mógł nawiązać lub utrzymać połączenia z RapidAPI. Spróbuj ponownie później. Próba została wliczona do limitu.');
}
export class ApiError extends Error{constructor(status,code,message){super(message);this.status=status;this.code=code;}}
const bytesToBase64=bytes=>btoa(String.fromCharCode(...bytes));
const base64ToBytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function cipherKey(master){if(!master||!/^[0-9a-f]{64}$/.test(master))throw new ApiError(503,'server_setup','Konfiguracja szyfrowania nie jest jeszcze gotowa.');return crypto.subtle.importKey('raw',Uint8Array.from(master.match(/../g),s=>parseInt(s,16)),'AES-GCM',false,['encrypt','decrypt']);}
export async function encryptSecret(secret,owner,master){const key=await cipherKey(master),iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(owner)},key,new TextEncoder().encode(secret));return {ciphertext:bytesToBase64(new Uint8Array(data)),iv:bytesToBase64(iv)};}
export async function decryptSecret(record,owner,master){try{const key=await cipherKey(master);return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:base64ToBytes(record.iv),additionalData:new TextEncoder().encode(owner)},key,base64ToBytes(record.ciphertext)));}catch{throw new ApiError(503,'secret_unavailable','Nie udało się odczytać klucza. Zapisz go ponownie w ustawieniach.');}}
export function validateKey(value){if(typeof value!=='string'||!/^[A-Za-z0-9_-]{20,256}$/.test(value.trim()))throw new ApiError(400,'invalid_key','Wklej samą wartość X-RapidAPI-Key, bez nazwy nagłówka.');return value.trim();}
export function validateIsbn(value){if(!validIsbn(value))throw new ApiError(400,'invalid_isbn','Podaj poprawny ISBN-10 lub ISBN-13.');return isbn13(value);}
export const SHARED_CREDENTIAL_OWNER = ':shared-amazon';
const WEEKLY_LIMIT = 100;
const LEGACY_WEEKLY_LIMIT = 500;
const GLOBAL_LIMIT = 10_000;
const MINUTE_LIMIT = 10;
const DAY_MS = 86_400_000;
const warsawDate = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Warsaw'});
const utcDate = now => new Date(now).toISOString().slice(0,10);

export function weekStart(now, shared = false) {
 const date = new Date((shared ? warsawDate.format(now) : utcDate(now)) + 'T00:00:00Z');
 date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
 return utcDate(date);
}

export async function usageStatus(db, owner, now = Date.now(), shared = false) {
 const daily = await db.prepare("SELECT COALESCE(SUM(used),0) AS used FROM amazon_usage WHERE meter_key>=? AND meter_key<=?")
  .bind(`daily:${owner}:${utcDate(now - 31 * DAY_MS)}`, `daily:${owner}:${utcDate(now)}`).first();
 const week = await db.prepare('SELECT used FROM amazon_usage WHERE meter_key=?')
  .bind(`week:${owner}:${weekStart(now, shared)}`).first();
 return {rolling31Days: daily?.used || 0, week: week?.used || 0, weeklyLimit: shared ? WEEKLY_LIMIT : LEGACY_WEEKLY_LIMIT, minuteLimit: MINUTE_LIMIT};
}

export async function reserveRequest(db, owner, limit, now = Date.now(), shared = false) {
 const day = utcDate(now);
 const cut = utcDate(now - 31 * DAY_MS);
 const daily = `daily:${owner}:${day}`;
 const weekly = `week:${owner}:${weekStart(now, shared)}`;
 const minute = `minute:${owner}:${Math.floor(now / 60000)}`;
 // Include pre-existing daily usage so activating the shared key cannot reset the pool.
 const globalUsage = "(SELECT COALESCE(SUM(used),0) FROM amazon_usage WHERE meter_key>='daily:' AND meter_key<'daily;' AND substr(meter_key,-10) BETWEEN ? AND ?)";
 const personalUsage = '(SELECT COALESCE(SUM(used),0) FROM amazon_usage WHERE meter_key>=? AND meter_key<=?)';
 const budget = shared ? [cut, day, GLOBAL_LIMIT] : [`daily:${owner}:${cut}`, daily, limit];
 const result = await db.batch([
  ...[daily, weekly, minute].map(key => db.prepare('INSERT OR IGNORE INTO amazon_usage(meter_key,used) VALUES (?,0)').bind(key)),
  db.prepare(`UPDATE amazon_usage SET used=used+1 WHERE meter_key=? AND ${shared ? globalUsage : personalUsage} < ? AND (SELECT used FROM amazon_usage WHERE meter_key=?) < ? AND (SELECT used FROM amazon_usage WHERE meter_key=?) < ?`)
   .bind(daily, ...budget, weekly, shared ? WEEKLY_LIMIT : LEGACY_WEEKLY_LIMIT, minute, MINUTE_LIMIT),
  db.prepare('UPDATE amazon_usage SET used=used+1 WHERE meter_key=? AND changes()=1').bind(weekly),
  db.prepare('UPDATE amazon_usage SET used=used+1 WHERE meter_key=? AND changes()=1').bind(minute)
 ]);
 if (result[3].meta.changes !== 1) {
  throw new ApiError(429, 'local_limit', shared
   ? 'Osiągnięto limit zapytań Amazon: tygodniowy, minutowy lub wspólny. Zapisane wyniki są nadal dostępne.'
   : 'Osiągnięto limit aplikacji: 31 dni, tydzień lub minuta. Wyniki zapisane w pamięci nadal są dostępne.');
 }
}
export async function cachedUpstream({db,owner,credential,master,path,params,fetcher=fetch,now=Date.now(),shared=false}){
 const url=new URL('https://'+HOST+path);for(const [k,v] of Object.entries({...params,country:'PL'}))url.searchParams.set(k,String(v));url.searchParams.sort();const cacheKey=url.pathname+'?'+url.searchParams.toString();
 const cached=await db.prepare('SELECT payload,expires_at FROM amazon_cache WHERE owner=? AND cache_key=? AND expires_at>?').bind(owner,cacheKey,now).first();
 if(cached)return {data:JSON.parse(cached.payload),cached:true,expiresAt:cached.expires_at};
 if(!credential?.enabled)throw new ApiError(409,'disabled','Zapisz klucz i włącz integrację w zakładce Konto → Amazon.');
 const key=await decryptSecret(credential,shared ? SHARED_CREDENTIAL_OWNER : owner,master);await reserveRequest(db,owner,credential.request_limit,now,shared);
 const signal=AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
 // Workers reject redirect:'error' before sending the request. Manual mode
 // keeps credentials on this host; reject redirects without following them.
 let response;try{response=await fetcher(url,{headers:{'X-RapidAPI-Host':HOST,'X-RapidAPI-Key':key},redirect:'manual',signal});}catch(e){throw transportError(e,signal);}
 if(response.status>=300&&response.status<400)throw new ApiError(502,'upstream_redirect','RapidAPI zwróciło przekierowanie. Ze względów bezpieczeństwa nie wysłano klucza pod inny adres.');
 if(!response.ok){const status=response.status===429?429:502,code=response.status===401||response.status===403?'upstream_auth':response.status===429?'upstream_limit':'upstream_error';throw new ApiError(status,code,code==='upstream_auth'?'RapidAPI odrzuciło dostęp. Sprawdź klucz i subskrypcję Real-Time Amazon Data.':code==='upstream_limit'?'RapidAPI zgłosiło przekroczenie limitu.':'Dostawca danych zwrócił błąd. Spróbuj później.');}
 let raw;try{raw=await response.text();}catch(e){throw transportError(e,signal);}
 let data;try{if(raw.length>2_000_000)throw new Error();data=JSON.parse(raw);if(data.status&&data.status!=='OK')throw new Error();if(!data.data||typeof data.data!=='object')throw new Error();}catch{throw new ApiError(502,'invalid_response','Dostawca zwrócił nieprawidłowe dane.');}
 const expiresAt=now+6*3600000;
 await db.prepare('INSERT INTO amazon_cache(owner,cache_key,payload,expires_at) VALUES (?,?,?,?) ON CONFLICT(owner,cache_key) DO UPDATE SET payload=excluded.payload,expires_at=excluded.expires_at').bind(owner,cacheKey,JSON.stringify(data.data),expiresAt).run();
 return {data:data.data,cached:false,expiresAt};
}
export function safeAmazonUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&(u.hostname==='amazon.pl'||u.hostname==='www.amazon.pl')?u.toString():null;}catch{return null;}}
export function searchCandidates(data){return (Array.isArray(data.products)?data.products:[]).slice(0,5).filter(p=>/^[A-Z0-9]{10}$/.test(p.asin)).map(p=>({asin:p.asin,title:typeof p.product_title==='string'?p.product_title.slice(0,300):'',url:safeAmazonUrl(p.product_url),price:typeof p.product_price==='string'||typeof p.product_price==='number'?p.product_price:null,currency:typeof p.currency==='string'?p.currency:null,editionVerified:false}));}
export function editionMatches(data,isbn){const info={...data.product_information,...data.product_details};return ['ISBN-10','ISBN-13','ISBN 10','ISBN 13'].some(k=>typeof info[k]==='string'&&validIsbn(info[k])&&isbn13(info[k])===isbn);}

export function bookMetadata(data,isbn){
 const text=value=>typeof value==='string'?value.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim().slice(0,300):'';
 const info={...data.product_information,...data.product_details};
 const author=text(data.product_author)||text(info.Author)||text(info.Autor)||
  (Array.isArray(data.product_authors)?data.product_authors.map(a=>text(typeof a==='string'?a:a?.name)).filter(Boolean).join(', ').slice(0,300):'');
 const publication=text(info['Publication date']||info['Publication Date']||info['Data publikacji']||info['Data wydania']);
 return {isbn,title:text(data.product_title),author,publisher:text(info.Publisher||info.Wydawca||info.Wydawnictwo),year:publication.match(/\b(?:18|19|20)\d{2}\b/)?.[0]||'',source:'Amazon.pl'};
}
