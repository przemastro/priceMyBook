export function isAppOwner(request,env){
 const email=request.headers.get('oai-authenticated-user-email');
 return !!request.headers.get('oai-authenticated-user-id')&&!!env.AI_BUDGET_ADMIN_EMAIL&&typeof email==='string'&&email.trim().toLowerCase()===env.AI_BUDGET_ADMIN_EMAIL.trim().toLowerCase();
}
export function bootstrapViewerEmails(env){
 try{const emails=JSON.parse(env.APP_BOOTSTRAP_VIEWER_EMAILS||'[]');return Array.isArray(emails)?emails.filter(v=>typeof v==='string').map(v=>v.trim().toLowerCase()):[];}catch{return [];}
}
export async function appAccessError(request,env){
 // Application membership is always enforced, including if activation config is lost.
 const deny=(status,message)=>Response.json({error:message,message},{status,headers:{'Cache-Control':'no-store'}});
 if(!request.headers.get('oai-authenticated-user-id')||!request.headers.get('oai-authenticated-user-email'))return deny(401,'Zaloguj się przez ChatGPT, aby otworzyć aplikację.');
 if(isAppOwner(request,env))return null;
 if(!env.DB)return deny(503,'Nie udało się sprawdzić dostępu. Spróbuj później.');
 try{
  const email=request.headers.get('oai-authenticated-user-email').trim().toLowerCase();
  const invitation=await env.DB.prepare('SELECT active FROM app_invitations WHERE email=?').bind(email).first();
  const allowed=invitation?invitation.active===1:bootstrapViewerEmails(env).includes(email);
  return allowed?null:deny(403,'To konto nie ma zaproszenia do aplikacji. Skontaktuj się z właścicielem.');
 }catch{return deny(503,'Nie udało się sprawdzić dostępu. Spróbuj później.');}
}
export async function withAppAccess(request,env,handler){
 const denied=await appAccessError(request,env);return denied||handler(request,env);
}
