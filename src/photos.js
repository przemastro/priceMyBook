import {libraryRequest} from './data.js';
export const photoSlots=[['front','Okładka'],['back','Tył książki'],['pages','Wnętrze i kartki'],['spine','Grzbiet'],['defect','Uszkodzenia']];
const bucket='book-photos';
export function photoObjectPath(userId,bookId,slot){
 if(!userId||!bookId||!photoSlots.some(([value])=>value===slot))throw new Error('Nieprawidłowa ścieżka zdjęcia.');
 return [userId,bookId,slot+'.jpg'].join('/');
}
export function photoPlan(width,height,maxSide=1600){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw new Error('Nieprawidłowy rozmiar zdjęcia.');
 const ratio=Math.min(1,maxSide/Math.max(width,height));return {width:Math.max(1,Math.round(width*ratio)),height:Math.max(1,Math.round(height*ratio))};
}
export function validatePhoto(file){
 if(!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type))throw new Error('Wybierz zdjęcie JPG, PNG, WebP lub AVIF. Zdjęcie HEIC zapisz najpierw jako JPG.');
 if(file.size>15*1024*1024)throw new Error('Zdjęcie jest za duże. Maksymalny rozmiar to 15 MB.');
}
let dbPromise;
function database(){
 if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
  const r=indexedDB.open('aestilibrum-media',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('photos',{keyPath:'id'});
  r.onerror=()=>{dbPromise=null;reject(new Error('Przeglądarka nie pozwala zapisać zdjęć.'));};
  r.onsuccess=()=>resolve(r.result);
 });return dbPromise;
}
async function readLocalPhotos(scope,bookId){
 const db=await database();return new Promise((resolve,reject)=>{
  const tx=db.transaction('photos','readonly');const values=[];
  photoSlots.forEach(([slot])=>{const r=tx.objectStore('photos').get([scope,bookId,slot].join(':'));r.onsuccess=()=>{if(r.result)values.push(r.result);};});
  tx.oncomplete=()=>resolve(values);tx.onerror=()=>reject(new Error('Nie udało się odczytać zdjęć.'));
 });
}
async function putLocal(record){
 const db=await database();await new Promise((resolve,reject)=>{
  const tx=db.transaction('photos','readwrite');tx.objectStore('photos').put(record);
  tx.oncomplete=resolve;tx.onerror=()=>reject(new Error(tx.error?.name==='QuotaExceededError'?'Brak miejsca na zdjęcia w przeglądarce. Poprzednie zdjęcie pozostaje zapisane.':'Zapis zdjęcia nie powiódł się.'));
  tx.onabort=()=>reject(new Error('Zapis zdjęcia został przerwany.'));
 });
}
async function syncPhoto(record,upload=true,onlyMissing=false){
 const form=new FormData();form.set('metadata',JSON.stringify({width:record.width,height:record.height,removed:!!record.removed}));
 if(upload&&record.blob)form.set('photo',record.blob,'photo.jpg');
 await libraryRequest('/api/library/photos?'+new URLSearchParams({bookId:record.bookId,slot:record.slot,...(onlyMissing?{ifAbsent:'1'}:{})}),{method:'PUT',body:form});
}
export async function storePhoto(record,{upload=true}={}){
 const local={...record,syncPending:record.scope!=='local'};await putLocal(local);
 if(record.scope==='local')return {synced:false};
 try{await syncPhoto(local,upload);await putLocal({...local,syncPending:false});return {synced:true};}
 catch(error){return {synced:false,error};}
}
export async function readPhotos(scope,bookId){
 const local=await readLocalPhotos(scope,bookId);
 if(scope==='local')return local;
 for(const record of local.filter(item=>item.syncPending)){try{await syncPhoto(record,!!record.blob);await putLocal({...record,syncPending:false});}catch{/* retry after the book exists or connectivity returns */}}
 const {photos:data}=await libraryRequest('/api/library/photos?'+new URLSearchParams({bookId}));
 const result=[];
 for(const row of data){
  const cached=local.find(item=>item.slot===row.slot);
  if(cached?.syncPending){result.push(cached);continue;}
  let blob=cached?.blob;
  if(!row.removed||!blob){
   const response=await fetch('/api/library/photos?'+new URLSearchParams({bookId,slot:row.slot}),{credentials:'same-origin',cache:'no-store',headers:{'X-Library-Owner':scope},signal:AbortSignal.timeout(30000)});
   if(!response.ok||!response.headers.get('content-type')?.startsWith('image/')){if(!blob)throw new Error('Nie udało się pobrać zdjęcia z konta.');}else blob=await response.blob();
  }
  const record={id:[scope,bookId,row.slot].join(':'),scope,bookId,slot:row.slot,removed:!!row.removed,width:row.width,height:row.height,savedAt:row.saved_at,blob,syncPending:false};await putLocal(record);result.push(record);
 }
 for(const pending of local.filter(item=>item.syncPending&&!data.some(row=>row.slot===item.slot)))result.push(pending);
 return result;
}
export async function migrateLocalPhotos(userId,bookIds){
 let synced=0;
 for(const bookId of bookIds)for(const record of await readLocalPhotos('local',bookId)){
  const cloud={...record,id:[userId,bookId,record.slot].join(':'),scope:userId,syncPending:true};await putLocal(cloud);
  try{await syncPhoto(cloud,true,true);await putLocal({...cloud,syncPending:false});synced++;}catch(error){throw new Error('Nie udało się przenieść zdjęć: '+error.message);}
 }
 return synced;
}
export async function preparePhoto(file){
 validatePhoto(file);
 let bitmap;
 try{bitmap=await createImageBitmap(file);}catch{throw new Error('Nie udało się otworzyć zdjęcia. Spróbuj zapisać je jako JPG.');}
 try{
  if(bitmap.width*bitmap.height>60000000)throw new Error('Zdjęcie ma zbyt dużą rozdzielczość. Zmniejsz je przed dodaniem.');
  const size=photoPlan(bitmap.width,bitmap.height);const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Brak obsługi zdjęć w tej przeglądarce.');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,size.width,size.height);ctx.drawImage(bitmap,0,0,size.width,size.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.85));if(!blob)throw new Error('Nie udało się przygotować zdjęcia.');return {blob,...size};
 }finally{bitmap.close();}
}
