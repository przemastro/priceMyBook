export async function readLibraryResponse(response){
 if(!response.headers.get('content-type')?.includes('application/json')){
  const status=response.status===401||response.ok?401:response.status;
  throw Object.assign(new Error(status===401?'Zaloguj się przez ChatGPT, aby otworzyć aplikację.':'Serwer nie zwrócił danych aplikacji. Spróbuj ponownie.'),{status});
 }
 const result=await response.json();
 if(!response.ok)throw Object.assign(new Error(result.error||result.message||'Nie udało się połączyć z księgozbiorem.'),{status:response.status});
 return result;
}
export const accessStateForError=error=>error.status===401?'signedOut':error.status===403?'denied':'unavailable';
