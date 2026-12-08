import {notify} from './notification-events.js';
const MAX_JSON=1024*1024;
const SLOTS=['front','back','pages','spine','defect'];
export class LibraryError extends Error{constructor(status,message){super(message);this.status=status;}}
export const libraryJson=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export function libraryOwner(request){
 const id=request.headers.get('oai-authenticated-user-id'),email=request.headers.get('oai-authenticated-user-email');
 if(!id||!email)throw new LibraryError(401,'Zaloguj się przez ChatGPT, aby otworzyć księgozbiór.');
 const expected=request.headers.get('x-library-owner');if(expected&&expected!==id)throw new LibraryError(409,'Konto ChatGPT zmieniło się. Odśwież aplikację przed zapisem.');
 return {id,email};
}
export function checkLibraryOrigin(request){
 const origin=request.headers.get('origin');
 if((origin&&origin!==new URL(request.url).origin)||request.headers.get('sec-fetch-site')==='cross-site')throw new LibraryError(403,'Otwórz aplikację ponownie, aby zapisać dane.');
}
export async function libraryBody(request){
 if(!request.headers.get('content-type')?.startsWith('application/json'))throw new LibraryError(415,'Wymagany JSON.');
 const reader=request.body?.getReader();if(!reader)throw new LibraryError(400,'Brak danych.');let size=0,parts=[];
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_JSON){await reader.cancel();throw new LibraryError(413,'Prześlij mniejszą porcję danych.');}parts.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
 try{return JSON.parse(new TextDecoder().decode(bytes));}catch{throw new LibraryError(400,'Nieprawidłowe dane.');}
}
export function validBook(book){
 if(!book||Array.isArray(book)||typeof book!=='object'||typeof book.id!=='string'||!book.id||book.id.length>150||typeof book.title!=='string'||!book.title.trim()||book.title.length>1000||JSON.stringify(book).length>300000)throw new LibraryError(400,'Książka musi mieć poprawny identyfikator i tytuł.');
 return book;
}
export function bookStatement(db,owner,book,{overwrite=true}={}){
 validBook(book);
 return db.prepare('INSERT INTO library_books(owner,book_id,payload,updated_at) VALUES (?,?,?,?) ON CONFLICT(owner,book_id) '+(overwrite?'DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at':'DO NOTHING')).bind(owner,book.id,JSON.stringify(book),new Date().toISOString());
}
export async function insertMissingBooks(db,owner,books){
 if(!Array.isArray(books)||books.length>100)throw new LibraryError(400,'Przenieś maksymalnie 100 książek naraz.');
 books.forEach(validBook);let added=0;
 for(let i=0;i<books.length;i+=25){const results=await db.batch(books.slice(i,i+25).map(book=>bookStatement(db,owner,book,{overwrite:false})));added+=results.reduce((sum,r)=>sum+(r.meta?.changes||0),0);}
 return added;
}
export async function handleLibrary(request,env){
 try{
  const user=libraryOwner(request);if(!env.DB)throw new LibraryError(503,'Księgozbiór jest chwilowo niedostępny.');
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS library_collections (owner TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (owner, name))').run();
  if(request.method==='GET'){
   const rows=await env.DB.prepare('SELECT payload FROM library_books WHERE owner=? ORDER BY updated_at DESC,book_id').bind(user.id).all();
   const collections=await env.DB.prepare('SELECT name FROM library_collections WHERE owner=? ORDER BY name').bind(user.id).all();
   return libraryJson({user,books:rows.results.map(row=>JSON.parse(row.payload)),collections:collections.results.map(row=>row.name)});
  }
  checkLibraryOrigin(request);
  if(request.method==='PUT'){const {book,collection}=await libraryBody(request);
   if(collection!==undefined){
    const name=typeof collection==='string'?collection.trim():'';
    if(!name||name.length>80||['wszystkie','kosz'].includes(name.toLocaleLowerCase('pl')))throw new LibraryError(400,'Podaj nazwę księgozbioru od 1 do 80 znaków.');
    await env.DB.prepare('INSERT OR IGNORE INTO library_collections (owner,name) VALUES (?,?)').bind(user.id,name).run();
    return libraryJson({collection:name});
   }
   await bookStatement(env.DB,user.id,book).run();
   if(['ready','indicative'].includes(book.valuation?.result?.status)&&Number.isFinite(book.valuation.result.recommended)){
    const signature=JSON.stringify([book.id,book.valuation.savedAt,book.valuation.fingerprint,book.valuation.result.recommended]);
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(signature)))).map(b=>b.toString(16).padStart(2,'0')).join('');
    await notify(env.DB,user.id,{key:'valuation:'+digest,kind:'valuation',title:'Wycena zapisana',body:'Zapisano wycenę książki „'+book.title.slice(0,200)+'”.',bookId:book.id});
   }
   return libraryJson({saved:true});}
  if(request.method==='POST'){const {books}=await libraryBody(request);return libraryJson({added:await insertMissingBooks(env.DB,user.id,books)});}
  return libraryJson({error:'Nieobsługiwana operacja.'},405);
 }catch(error){return libraryJson({error:error instanceof LibraryError?error.message:'Nie udało się odczytać lub zapisać księgozbioru. Spróbuj ponownie.'},error.status||500);}
}
export function photoCoordinates(url){
 const bookId=url.searchParams.get('bookId'),slot=url.searchParams.get('slot');
 if(!bookId||bookId.length>150||(slot&&!SLOTS.includes(slot)))throw new LibraryError(400,'Nieprawidłowe zdjęcie.');
 return {bookId,slot};
}
const photoRow=(db,owner,bookId,slot)=>db.prepare('SELECT * FROM library_photos WHERE owner=? AND book_id=? AND slot=?').bind(owner,bookId,slot).first();
export async function saveLibraryPhoto(env,owner,bookId,slot,metadata,blob,{onlyMissing=false}={}){
 if(!SLOTS.includes(slot))throw new LibraryError(400,'Nieprawidłowe miejsce zdjęcia.');
 const old=await photoRow(env.DB,owner,bookId,slot);if(onlyMissing&&old)return;
 let objectKey=old?.object_key;
 if(blob){
  if(blob.size>4*1024*1024||blob.size<3||!['image/jpeg','image/png','image/webp'].includes(blob.type))throw new LibraryError(400,'Zdjęcie musi mieć format JPG, PNG lub WebP i rozmiar do 4 MB.');
  const bytes=new Uint8Array(await blob.arrayBuffer());const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255,png=bytes[0]===137&&bytes[1]===80&&bytes[2]===78,webp=String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
  if(!(blob.type==='image/jpeg'&&jpeg||blob.type==='image/png'&&png||blob.type==='image/webp'&&webp))throw new LibraryError(400,'Plik nie jest obsługiwanym zdjęciem.');
  objectKey='library/'+encodeURIComponent(owner)+'/'+crypto.randomUUID();await env.BUCKET.put(objectKey,bytes,{httpMetadata:{contentType:blob.type}});
 }
 if(!objectKey)throw new LibraryError(400,'Najpierw dodaj zdjęcie.');
 const width=Number(metadata.width),height=Number(metadata.height);if(!Number.isInteger(width)||width<1||width>20000||!Number.isInteger(height)||height<1||height>20000)throw new LibraryError(400,'Nieprawidłowy rozmiar zdjęcia.');
 await env.DB.prepare('INSERT INTO library_photos(owner,book_id,slot,object_key,removed,width,height,saved_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(owner,book_id,slot) '+(onlyMissing?'DO NOTHING':'DO UPDATE SET object_key=excluded.object_key,removed=excluded.removed,width=excluded.width,height=excluded.height,saved_at=excluded.saved_at')).bind(owner,bookId,slot,objectKey,metadata.removed?1:0,width,height,new Date().toISOString()).run();
}
export async function handleLibraryPhotos(request,env){
 try{
  const user=libraryOwner(request);if(!env.DB||!env.BUCKET)throw new LibraryError(503,'Zapis zdjęć jest chwilowo niedostępny.');
  const url=new URL(request.url),{bookId,slot}=photoCoordinates(url);
  if(request.method==='GET'){
   if(slot){const row=await photoRow(env.DB,user.id,bookId,slot);if(!row)throw new LibraryError(404,'Nie znaleziono zdjęcia.');const object=await env.BUCKET.get(row.object_key);if(!object)throw new LibraryError(404,'Nie znaleziono pliku zdjęcia.');return new Response(object.body,{headers:{'Content-Type':object.httpMetadata?.contentType||'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}
   const rows=await env.DB.prepare('SELECT slot,removed,width,height,saved_at FROM library_photos WHERE owner=? AND book_id=?').bind(user.id,bookId).all();return libraryJson({photos:rows.results});
  }
  if(request.method!=='PUT')return libraryJson({error:'Nieobsługiwana operacja.'},405);
  checkLibraryOrigin(request);if(!slot)throw new LibraryError(400,'Wybierz miejsce zdjęcia.');
  if(Number(request.headers.get('content-length'))>5*1024*1024)throw new LibraryError(413,'Zdjęcie jest za duże.');
  const form=await request.formData();let metadata;try{metadata=JSON.parse(String(form.get('metadata')));}catch{throw new LibraryError(400,'Nieprawidłowe dane zdjęcia.');}
  const blob=form.get('photo');if(blob&&typeof blob==='string')throw new LibraryError(400,'Nieprawidłowy plik zdjęcia.');
  await saveLibraryPhoto(env,user.id,bookId,slot,metadata,blob,{onlyMissing:url.searchParams.get('ifAbsent')==='1'});return libraryJson({saved:true});
 }catch(error){return libraryJson({error:error instanceof LibraryError?error.message:'Nie udało się zsynchronizować zdjęcia.'},error.status||500);}
}
