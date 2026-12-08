import test from 'node:test';
import assert from 'node:assert/strict';
import {saveComparison} from '../src/comparison-edit.js';
test('editing replaces the same observation without duplicating evidence or mutating prior values',()=>{
 const original=[{id:'a',source:'Allegro',price:19.9,condition:'Dobry'},{id:'b',source:'Other',price:30}];
 const updated=saveComparison(original,{id:'temporary',condition:'Nowa',price:19.9},'a');
 assert.equal(updated.length,2);assert.equal(updated[0].id,'a');assert.equal(updated[0].source,'Allegro');assert.equal(updated[0].condition,'Nowa');
 assert.equal(original[0].condition,'Dobry');assert.strictEqual(updated[1],original[1]);
 assert.equal(saveComparison(original,{id:'c',price:22}).length,3);
 assert.throws(()=>saveComparison(original,{price:1},'missing'),/Nie znaleziono/);
});
