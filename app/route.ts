import html from "../public/index.html?raw";
import {env} from 'cloudflare:workers';
import {appAccessError} from '../server/app-access.js';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const denied=await appAccessError(request,env);
 if(denied){
  const title=denied.status===401?'Zaloguj się do Aestilibrum':denied.status===403?'To konto nie ma zaproszenia':'Nie udało się sprawdzić dostępu';
  return new Response(`<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Aestilibrum — dostęp</title><link rel="stylesheet" href="/styles.css"><main class="app-shell"><h1>${title}</h1><p>Dostęp do książek i funkcji mają tylko konta zaproszone przez właściciela.</p><a class="primary" href="/signin-with-chatgpt?return_to=%2F" target="_top">Zaloguj się przez ChatGPT</a><p><a href="/signout-with-chatgpt?return_to=%2F" target="_top">Wybierz inne konto</a></p></main></html>`,{status:denied.status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
 }
 return new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store"}});
}
