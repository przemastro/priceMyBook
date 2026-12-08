import {libraryOwner,libraryJson,LibraryError,checkLibraryOrigin,libraryBody} from './library-handler.js';
import {isAppOwner,bootstrapViewerEmails} from './app-access.js';
export function invitationEmail(value){
 if(typeof value!=='string'||value.length>254||!value.trim()||!/^\S+@[^\s@]+\.[^\s@]+$/.test(value.trim())||/[\r\n]/.test(value))throw new LibraryError(400,'Podaj poprawny adres e-mail konta ChatGPT.');
 return value.trim().toLowerCase();
}
export async function handleInvitations(request,env){
 try{
  libraryOwner(request);const canManage=isAppOwner(request,env),enabled=env.APP_INVITES_ENABLED==='true';
  if(request.method==='GET'){
   if(!canManage)return libraryJson({canManage:false,enabled});
   if(!env.DB)throw new LibraryError(503,'Lista zaproszeń jest chwilowo niedostępna.');
   const rows=await env.DB.prepare('SELECT email,active,invited_at AS invitedAt,updated_at AS updatedAt FROM app_invitations ORDER BY updated_at DESC LIMIT 500').all();
   const inherited=bootstrapViewerEmails(env).filter(email=>!rows.results.some(row=>row.email===email)&&email!==env.AI_BUDGET_ADMIN_EMAIL.trim().toLowerCase()).map(email=>({email,active:1,invitedAt:null,updatedAt:null}));
   return libraryJson({canManage:true,enabled,items:[...rows.results,...inherited]});
  }
  if(!canManage)throw new LibraryError(403,'Tylko właściciel może zarządzać dostępem.');
  checkLibraryOrigin(request);
  if(!enabled)throw new LibraryError(409,'Zaproszenia oczekują na włączenie nowej kontroli dostępu.');
  if(!env.DB)throw new LibraryError(503,'Lista zaproszeń jest chwilowo niedostępna.');
  const body=await libraryBody(request),email=invitationEmail(body.email),at=new Date().toISOString();
  if(request.method==='POST'){
   await env.DB.prepare('INSERT INTO app_invitations(email,active,invited_at,updated_at) VALUES (?,1,?,?) ON CONFLICT(email) DO UPDATE SET active=1,updated_at=excluded.updated_at').bind(email,at,at).run();
   return libraryJson({added:true,email});
  }
  if(request.method==='PATCH'){
   if(email===env.AI_BUDGET_ADMIN_EMAIL.trim().toLowerCase())throw new LibraryError(400,'Dostęp właściciela jest zarządzany oddzielnie.');
   if(typeof body.active!=='boolean')throw new LibraryError(400,'Wybierz zmianę dostępu.');
   await env.DB.prepare('INSERT INTO app_invitations(email,active,invited_at,updated_at) VALUES (?,?,?,?) ON CONFLICT(email) DO UPDATE SET active=excluded.active,updated_at=excluded.updated_at').bind(email,body.active?1:0,at,at).run();return libraryJson({saved:true});
  }
  return libraryJson({error:'Nieobsługiwana operacja.'},405);
 }catch(error){return libraryJson({error:error instanceof LibraryError?error.message:'Nie udało się zmienić zaproszeń.'},error.status||500);}
}
