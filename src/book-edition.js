export const editionFields=['title','author','publisher','year','editionNumber'];

export const collectibleFeatures=[
 ['firstEdition','Pierwsze wydanie'],
 ['signature','Podpis lub możliwy autograf'],
 ['dedication','Dedykacja'],
 ['numbered','Numerowany egzemplarz'],
 ['collectors','Wydanie kolekcjonerskie']
];

const clean=value=>typeof value==='string'?value.trim().replace(/\s+/g,' '):'';
export function editionIdentity(book){
 const fields=editionFields.map(field=>clean(book[field]).toLocaleLowerCase('pl'));
 const [title,,publisher,year]=fields;
 return title&&publisher&&/^\d{4}$/.test(year)?JSON.stringify(fields):'';
}

export function confirmedEditionKey(book){
 return book.editionConfirmed===true?editionIdentity(book):'';
}

export function documentedFeatures(book){
 return collectibleFeatures.flatMap(([key,label])=>{
  const evidence=clean(book.copyFeatures?.[key]);
  return evidence?[{key,label,evidence}]:[];
 });
}
