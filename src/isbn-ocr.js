import {validIsbn,isbn13} from './domain.js';

// Keep only complete ISBN tokens; never repair digits or extract a substring
// from a longer number. The user confirms the edition before a catalog request.
export function isbnCandidates(text){
 const result=[];
 for(const line of String(text).split(/[\r\n]+/)){
  const tokens=line.toUpperCase().match(/[0-9X](?:[0-9X\s\-–—]*[0-9X])?/g)||[];
  for(const token of tokens){
   const value=token.replace(/[\s\-–—]/g,'');
   if((value.length===10||value.length===13)&&validIsbn(value)){
    const normalized=isbn13(value);if(!result.includes(normalized))result.push(normalized);
   }
  }
 }
 return result;
}
