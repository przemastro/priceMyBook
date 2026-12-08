import {libraryOwner,libraryJson,LibraryError,checkLibraryOrigin,libraryBody} from './library-handler.js';
export async function handleNotifications(request,env){
 try{
  const owner=libraryOwner(request);if(!env.DB)throw new LibraryError(503,'Powiadomienia są chwilowo niedostępne.');
  if(request.method==='GET'){
   const before=new Date().toISOString();
   const rows=await env.DB.prepare('SELECT event_key AS id,title,body,book_id AS bookId,kind,created_at AS createdAt,read_at AS readAt FROM notifications WHERE owner=? AND created_at<=? ORDER BY created_at DESC,event_key DESC LIMIT 100').bind(owner.id,before).all();
   const count=await env.DB.prepare('SELECT COUNT(*) AS count FROM notifications WHERE owner=? AND read_at IS NULL AND created_at<=?').bind(owner.id,before).first();
   return libraryJson({items:rows.results,unread:count.count,before});
  }
  if(request.method!=='PATCH')return libraryJson({error:'Nieobsługiwana operacja.'},405);
  checkLibraryOrigin(request);const {id,all,before}=await libraryBody(request);
  if(all!==true&&(typeof id!=='string'||!id||id.length>300))throw new LibraryError(400,'Wybierz powiadomienie.');
  const at=new Date().toISOString();
  // Mark only the displayed snapshot; a concurrently arriving event stays unread.
  if(all===true){
   if(!before||!Number.isFinite(Date.parse(before)))throw new LibraryError(400,'Odśwież listę powiadomień.');
   await env.DB.prepare('UPDATE notifications SET read_at=? WHERE owner=? AND read_at IS NULL AND created_at<=?').bind(at,owner.id,before).run();
  }else await env.DB.prepare('UPDATE notifications SET read_at=? WHERE owner=? AND event_key=? AND read_at IS NULL').bind(at,owner.id,id).run();
  return libraryJson({saved:true});
 }catch(error){return libraryJson({error:error instanceof LibraryError?error.message:'Nie udało się pobrać lub zmienić powiadomień.'},error.status||500);}
}
