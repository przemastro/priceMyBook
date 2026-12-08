import {defectsList} from './domain.js';
export const conditions=['Jak nowy','Bardzo dobry','Dobry','Przeciętny','Słaby'];
export const defectKeys=defectsList.map(([key])=>key);
export const requiredPhotoSlots=['front','spine','pages'];
export const photoSlots=['front','back','pages','spine','defect'];
export function validateAssessment(value){
 if(!value||typeof value.isBook!=='boolean'||typeof value.sufficient!=='boolean'||!['low','medium','high'].includes(value.confidence)||!(value.condition===null||conditions.includes(value.condition)))throw new Error('Nieprawidłowy wynik analizy. Spróbuj ponownie.');
 if(!Array.isArray(value.findings)||value.findings.length!==6||new Set(value.findings.map(f=>f.key)).size!==6||value.findings.some(f=>!defectKeys.includes(f.key)||!['present','absent','not_visible'].includes(f.status)||typeof f.evidence!=='string'||f.evidence.length>700))throw new Error('Niepełna lista obserwacji AI.');
 if(!Array.isArray(value.photoChecks)||value.photoChecks.length<3||value.photoChecks.length>5||new Set(value.photoChecks.map(p=>p.slot)).size!==value.photoChecks.length||value.photoChecks.some(p=>!photoSlots.includes(p.slot)||!['usable','retake'].includes(p.status)||typeof p.issue!=='string'||p.issue.length>500))throw new Error('Nieprawidłowa ocena jakości zdjęć.');
 if(typeof value.summary!=='string'||value.summary.length>1500||!Array.isArray(value.limitations)||value.limitations.length>8||value.limitations.some(v=>typeof v!=='string'||v.length>500))throw new Error('Nieprawidłowe uzasadnienie AI.');
 if((!value.isBook||!value.sufficient)&&value.condition!==null)throw new Error('AI oceniło niewystarczające zdjęcia. Dodaj ostrzejsze ujęcia.');
 return value;
}
export function photoRevision(photos){return photos.filter(p=>!p.removed).map(p=>p.slot+':'+p.savedAt).sort().join('|');}
export function applyAssessment(book,assessment,revision,now=new Date().toISOString()){
 validateAssessment(assessment);if(!assessment.isBook||!assessment.sufficient||!assessment.condition)throw new Error('Dodaj czytelne zdjęcia książki przed zastosowaniem oceny.');
 const defects={...book.defects};for(const f of assessment.findings){if(f.status==='present')defects[f.key]=true;else if(f.status==='absent')defects[f.key]=false;}
 const condition=defects.missing?'Słaby':assessment.condition;
 return {...book,defects,condition,conditionAssessment:{...assessment,photoRevision:revision,appliedAt:now,appliedCondition:condition}};
}


export function conditionInputRevision(book){
 return JSON.stringify([
  book.id,book.isbn,book.title,book.author,book.publisher,book.year,book.condition,
  defectKeys.map(key=>!!book.defects?.[key]),book.conditionAssessment?.appliedAt
 ]);
}

export function applyReviewedCondition(current,reviewed,expectedRevision){
 if(conditionInputRevision(current)!==expectedRevision)return current;
 const {condition,defects,conditionAssessment}=reviewed;
 return {...current,condition,defects,conditionAssessment};
}
