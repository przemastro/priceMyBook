import {libraryOwner,libraryJson,LibraryError,checkLibraryOrigin,libraryBody} from './library-handler.js';
import {journeyPages} from '../src/journey-state.js';
export function validDraft(draft){
 if(draft===null)return;
 if(!draft||draft.version!==1||!['scan','collect','valuation','selling'].includes(draft.kind)||!journeyPages.includes(draft.page)||!draft.draft||typeof draft.draft.id!=='string'||!draft.draft.id||draft.draft.id.length>150||typeof draft.isbn!=='string'||draft.isbn.length>100||(draft.active!==null&&typeof draft.active!=='string')||typeof draft.unsaved!=='boolean'||typeof draft.savedAt!=='string'||JSON.stringify(draft).length>300000)throw new LibraryError(400,'Nieprawidłowy szkic.');
}
export async function handleDraft(request,env){
 try{
  const owner=libraryOwner(request);if(!env.DB)throw new LibraryError(503,'Synchronizacja szkicu jest niedostępna.');
  if(request.method==='GET'){
   const row=await env.DB.prepare('SELECT payload,revision FROM library_drafts WHERE owner=?').bind(owner.id).first();
   return libraryJson({draft:row?.payload?JSON.parse(row.payload):null,revision:row?.revision||0});
  }
  if(request.method!=='PUT')return libraryJson({error:'Nieobsługiwana operacja.'},405);
  checkLibraryOrigin(request);const {draft,expectedRevision}=await libraryBody(request);validDraft(draft);
  if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw new LibraryError(400,'Nieprawidłowa wersja szkicu.');
  // Atomic compare-and-swap, including a tombstone when a journey is finished.
  const payload=draft===null?null:JSON.stringify(draft);
  const updated=expectedRevision===0
   ?await env.DB.prepare('INSERT INTO library_drafts(owner,payload,revision) VALUES (?,?,1) ON CONFLICT(owner) DO NOTHING RETURNING revision').bind(owner.id,payload).first()
   :await env.DB.prepare('UPDATE library_drafts SET payload=?,revision=revision+1 WHERE owner=? AND revision=? RETURNING revision').bind(payload,owner.id,expectedRevision).first();
  if(!updated)throw new LibraryError(409,'Szkic zmieniono na innym urządzeniu. Twoja lokalna kopia pozostała zachowana.');
  return libraryJson({revision:updated.revision});
 }catch(error){return libraryJson({error:error instanceof LibraryError?error.message:'Nie udało się zsynchronizować szkicu.'},error.status||500);}
}
