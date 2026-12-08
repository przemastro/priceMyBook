import {createClient} from '@supabase/supabase-js';
import config from '../supabase/public-config.json' with {type:'json'};
import {LibraryError,libraryOwner,libraryJson,checkLibraryOrigin,libraryBody,insertMissingBooks,saveLibraryPhoto} from './library-handler.js';
export async function legacySource(token){
 const client=createClient(config.url,config.key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:'Bearer '+token}}});
 const {data,error}=await client.auth.getUser(token);
 if(error||!data.user?.email_confirmed_at)throw new LibraryError(401,'Zaloguj się jednorazowo do dotychczasowego konta Google.');
 return {user:data.user,client};
}
export async function handleLibraryMigration(request,env,{source=legacySource}={}){
 try{
  const owner=libraryOwner(request);checkLibraryOrigin(request);
  if(!env.DB||!env.BUCKET)throw new LibraryError(503,'Przenoszenie jest chwilowo niedostępne.');
  const {token}=await libraryBody(request);if(typeof token!=='string'||token.length>12000||token.length<20)throw new LibraryError(401,'Otwórz dotychczasowe konto Google.');
  const {user,client}=await source(token);
  if(user.email?.toLowerCase()!==owner.email.toLowerCase())throw new LibraryError(409,'Dotychczasowe konto Google ma inny adres e-mail niż konto ChatGPT. Zaloguj się do właściwego konta przed przeniesieniem.');
  let added=0,photos=0;
  for(let offset=0;;offset+=100){
   const result=await client.from('books').select('*').eq('user_id',user.id).order('id').range(offset,offset+99);if(result.error)throw new LibraryError(502,'Nie udało się odczytać dotychczasowych książek. Spróbuj ponownie.');
   const rows=result.data;added+=await insertMissingBooks(env.DB,owner.id,rows.map(row=>({...row.details,id:row.id,title:row.title})));
   for(const row of rows){
    const media=await client.from('book_photos').select('*').eq('user_id',user.id).eq('book_id',row.id);if(media.error)throw new LibraryError(502,'Nie udało się odczytać dotychczasowych zdjęć. Spróbuj ponownie.');
    for(const photo of media.data){
     const exists=await env.DB.prepare('SELECT slot FROM library_photos WHERE owner=? AND book_id=? AND slot=?').bind(owner.id,row.id,photo.slot).first();if(exists)continue;
     // An object path is read only after the legacy account and ownership have been verified.
     if(!photo.object_path?.startsWith(user.id+'/'+row.id+'/'))throw new LibraryError(409,'Zdjęcie ma nieprawidłową ścieżkę.');
     const downloaded=await client.storage.from('book-photos').download(photo.object_path);if(downloaded.error)throw new LibraryError(502,'Nie udało się przenieść zdjęcia. Ponów próbę; źródłowe dane pozostały bez zmian.');
     await saveLibraryPhoto(env,owner.id,row.id,photo.slot,photo,downloaded.data,{onlyMissing:true});photos++;
    }
   }
   if(rows.length<100)break;
  }
  return libraryJson({added,photos});
 }catch(error){return libraryJson({error:error instanceof LibraryError?error.message:'Przenoszenie nie zostało dokończone. Możesz ponowić próbę; źródłowe dane pozostały bez zmian.'},error.status||500);}
}
