export function saveComparison(offers,entry,editingId=null){
 if(editingId){
  if(!offers.some(o=>o.id===editingId))throw new Error('Nie znaleziono edytowanego porównania.');
  return offers.map(o=>o.id===editingId?{...o,...entry,id:editingId}:o);
 }
 return [...offers,entry];
}
