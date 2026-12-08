import {ApiError,HOST,encryptSecret,decryptSecret,SHARED_CREDENTIAL_OWNER,validateKey,validateIsbn,usageStatus,cachedUpstream,searchCandidates,editionMatches,bookMetadata} from './amazon-core.js';
import {isAppOwner} from './app-access.js';
function json(data,status=200){return Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});}
async function body(request){if(!request.headers.get('content-type')?.startsWith('application/json'))throw new ApiError(415,'content_type','Wymagany JSON.');const raw=await request.text();if(raw.length>8192)throw new ApiError(413,'too_large','Żądanie jest za duże.');try{return JSON.parse(raw);}catch{throw new ApiError(400,'invalid_json','Nieprawidłowe żądanie.');}}
export async function handleAmazon(request,env,{fetcher=fetch,now=Date.now()}={}){
 try{
  const url=new URL(request.url),owner=request.headers.get('oai-authenticated-user-id');
  if(url.pathname==='/api/amazon/health'&&request.method==='GET'){if(!env.DB||!env.AMAZON_ENCRYPTION_KEY)throw new ApiError(503,'server_setup','Integracja jest jeszcze konfigurowana.');await env.DB.prepare('SELECT owner FROM amazon_credentials LIMIT 0').all();return json({version:'0.5',ready:true});}
  if(!owner)throw new ApiError(401,'sign_in','Zaloguj się przez ChatGPT, aby skonfigurować Amazon.');
  if(!env.DB||!env.AMAZON_ENCRYPTION_KEY)throw new ApiError(503,'server_setup','Integracja jest jeszcze konfigurowana.');
  if(request.method!=='GET'&&(request.headers.get('origin')!==url.origin||request.headers.get('sec-fetch-site')==='cross-site'))throw new ApiError(403,'origin','Otwórz ustawienia bezpośrednio w Aestilibrum.');
  const path=url.pathname.slice('/api/amazon/'.length),db=env.DB;
  const shared = !!env.AI_BUDGET_ADMIN_EMAIL;
  const canManage = !shared || isAppOwner(request, env);
  const credentialOwner = shared ? SHARED_CREDENTIAL_OWNER : owner;
  const readCredential = account => db.prepare('SELECT * FROM amazon_credentials WHERE owner=?').bind(account).first();
  if (['key', 'pause', 'resume'].includes(path) && !canManage) {
   throw new ApiError(403, 'owner_required', 'Kluczem Amazon zarządza właściciel aplikacji.');
  }
  let credential = await readCredential(credentialOwner);
  if (shared && canManage && !credential && (path === 'status' || ['lookup', 'metadata', 'offers'].includes(path))) {
   const previous = await readCredential(owner);
   if (previous) {
    const key = await decryptSecret(previous, owner, env.AMAZON_ENCRYPTION_KEY);
    const encrypted = await encryptSecret(key, credentialOwner, env.AMAZON_ENCRYPTION_KEY);
    await db.prepare('INSERT OR IGNORE INTO amazon_credentials(owner,ciphertext,iv,enabled,request_limit,updated_at) VALUES (?,?,?,?,?,?)')
     .bind(credentialOwner, encrypted.ciphertext, encrypted.iv, previous.enabled, previous.request_limit, new Date(now).toISOString()).run();
    credential = await readCredential(credentialOwner);
   }
  }
  if(path==='status'&&request.method==='GET')return json({configured:!!credential,enabled:!!credential?.enabled,limit:credential?.request_limit??100,host:HOST,shared,canManage,usage:await usageStatus(db,owner,now,shared)});
  if(path==='key'&&request.method==='POST'){
   const input=await body(request),key=validateKey(input.key),encrypted=await encryptSecret(key,credentialOwner,env.AMAZON_ENCRYPTION_KEY);
   await db.prepare('INSERT INTO amazon_credentials(owner,ciphertext,iv,enabled,request_limit,updated_at) VALUES (?,?,?,1,100,?) ON CONFLICT(owner) DO UPDATE SET ciphertext=excluded.ciphertext,iv=excluded.iv,enabled=1,updated_at=excluded.updated_at').bind(credentialOwner,encrypted.ciphertext,encrypted.iv,new Date(now).toISOString()).run();
   if (!shared) await db.prepare('DELETE FROM amazon_cache WHERE owner=?').bind(owner).run();
   return json({configured:true,enabled:true,message:'Klucz zapisany. Nie wykonano płatnego zapytania.'});
  }
  if (path === 'pause' && request.method === 'POST') {
   await db.prepare('UPDATE amazon_credentials SET enabled=0 WHERE owner=?').bind(credentialOwner).run();
   return json({enabled:false});
  }
  if (path === 'resume' && request.method === 'POST' && shared && credential) {
   await db.prepare('UPDATE amazon_credentials SET enabled=1 WHERE owner=?').bind(credentialOwner).run();
   return json({enabled:true});
  }
  if(['lookup','metadata','offers'].includes(path)&&request.method==='POST'){
   const input=await body(request),isbn=validateIsbn(input.isbn);
   if(!credential?.enabled)throw new ApiError(409,'disabled',shared ? 'Wspólna integracja Amazon jest niedostępna. Zarządza nią właściciel aplikacji.' : 'Najpierw zapisz klucz i włącz integrację.');
   const call=(path,params)=>cachedUpstream({db,owner,credential,master:env.AMAZON_ENCRYPTION_KEY,path,params,fetcher,now,shared});
   if(path==='lookup'){const result=await call('/search',{query:isbn,page:1});return json({isbn,country:'PL',candidates:searchCandidates(result.data),cached:result.cached,expiresAt:result.expiresAt,usage:await usageStatus(db,owner,now,shared)});}
   if(typeof input.asin!=='string'||!(/^[A-Z0-9]{10}$/).test(input.asin))throw new ApiError(400,'invalid_asin','Wybierz produkt z wyników.');
   // Only a candidate previously found for this ISBN may be requested.
   const search=await db.prepare('SELECT payload FROM amazon_cache WHERE owner=? AND cache_key=? AND expires_at>?').bind(owner,'/search?country=PL&page=1&query='+isbn,now).first();
   if(!search||!searchCandidates(JSON.parse(search.payload)).some(p=>p.asin===input.asin))throw new ApiError(400,'unknown_candidate','Najpierw wyszukaj ISBN i wybierz znalezione wydanie.');
   const details=await call('/product-details',{asin:input.asin});
   if(!editionMatches(details.data,isbn))throw new ApiError(422,'edition_unverified','Nie potwierdzono ISBN wydania. Oferty nie zostały pobrane.');
   if(path==='metadata'){const book=bookMetadata(details.data,isbn);if(!book.title)throw new ApiError(422,'metadata_missing','Amazon nie zwrócił tytułu potwierdzonego wydania.');return json({isbn,asin:input.asin,editionVerified:true,book});}
   const result=await call('/product-offers',{asin:input.asin});
   const offers=(Array.isArray(result.data.product_offers)?result.data.product_offers:[]).slice(0,30).map(o=>({seller:typeof o.seller==='string'?o.seller.slice(0,160):'Brak sprzedawcy',condition:typeof o.product_condition==='string'?o.product_condition.slice(0,100):'Nieznany',price:typeof o.product_price==='string'||typeof o.product_price==='number'?o.product_price:null,currency:typeof o.currency==='string'?o.currency:null,delivery:typeof o.delivery_price==='string'?o.delivery_price:null}));
   return json({isbn,asin:input.asin,editionVerified:true,offers,cached:result.cached,expiresAt:result.expiresAt,usage:await usageStatus(db,owner,now,shared)});
  }
  return json({error:'not_found',message:'Nie znaleziono operacji.'},404);
 }catch(e){return json({error:e instanceof ApiError?e.code:'server_error',message:e instanceof ApiError?e.message:'Nie udało się wykonać operacji. Spróbuj ponownie później.'},e instanceof ApiError?e.status:500);}
}
