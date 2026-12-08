import {createClient} from '@supabase/supabase-js';
import {readLibraryResponse} from './library-response.js';
import {isbn13,parseStored,removeTestBooks} from './domain.js';
export const storageKey='aestilibrum.books.v2';
const config=typeof __APP_CONFIG__==='undefined'?{url:'',key:''}:__APP_CONFIG__;
export const supabase=config.url&&config.key?createClient(config.url,config.key):null;
export async function googleAvailable(){
 if(!supabase)return false;
 const r=await fetch(config.url+'/auth/v1/settings',{headers:{apikey:config.key},signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw new Error('Nie udało się sprawdzić dostępności logowania.');
 return (await r.json()).external?.google===true;
}
export function readLocal(){
 const books=parseStored(localStorage.getItem(storageKey)),clean=removeTestBooks(books);
 if(clean.length!==books.length)localStorage.setItem(storageKey,JSON.stringify(clean));
 return clean;
}
export function writeLocal(books){localStorage.setItem(storageKey,JSON.stringify(books));}
export {lookupBook} from './book-lookup.js';
let cloudIdentity=null;
export async function libraryRequest(path='/api/library',options={}){
 const headers=new Headers(options.headers);if(cloudIdentity)headers.set('X-Library-Owner',cloudIdentity);
 const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...options,headers,signal:options.signal||AbortSignal.timeout(30000)});
 return readLibraryResponse(response);
}
export async function getLibrary(){const result=await libraryRequest();cloudIdentity=result.user.id;return result;}
export async function loadCloud(){return removeTestBooks((await getLibrary()).books);}
export async function createCloudCollection(collection){return libraryRequest('/api/library',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({collection})});}
export async function saveCloud(book){await libraryRequest('/api/library',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({book})});}
export async function migrateLocalToCloud(books){
 let added=0;for(let i=0;i<books.length;i+=25){const result=await libraryRequest('/api/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({books:books.slice(i,i+25)})});added+=result.added;}return added;
}
export async function migrateLegacyAccount(token){return libraryRequest('/api/library/migrate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),signal:AbortSignal.timeout(180000)});}
