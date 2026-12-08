const text=(value,limit=300)=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,limit):'';

export async function findEditionCandidates({title,author},signal,{fetcher=fetch}={}){
 const safeTitle=text(title,150),safeAuthor=text(author,120);
 if(!safeTitle)throw new Error('Podaj tytuł ze strony tytułowej.');
 const query=[safeTitle,safeAuthor].filter(Boolean).join(' ');
 const params=new URLSearchParams({q:query,maxResults:'10',printType:'books'});
 const response=await fetcher('https://www.googleapis.com/books/v1/volumes?'+params,{signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])});
 if(!response.ok)throw new Error('Google Books nie odpowiedziało. Możesz wpisać dane wydania ręcznie.');
 const payload=await response.json();
 return (Array.isArray(payload.items)?payload.items:[]).flatMap(item=>{
  const info=item?.volumeInfo;
  if(!item?.id||!text(info?.title))return [];
  return [{
   id:item.id,title:text(info.title),author:(Array.isArray(info.authors)?info.authors:[]).map(name=>text(name,120)).filter(Boolean).join(', ').slice(0,300),
   publisher:text(info.publisher),year:text(info.publishedDate,20).match(/^\d{4}\b/)?.[0]||'',
   source:'Google Books'
  }];
 });
}
