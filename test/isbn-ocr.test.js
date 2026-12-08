import test from 'node:test';
import assert from 'node:assert/strict';
import {isbnCandidates} from '../src/isbn-ocr.js';
test('OCR accepts printed ISBN-10/13 with separators and deduplicates editions',()=>{
 assert.deepEqual(isbnCandidates('ISBN 978-0-140-32872-1\nISBN 0-14-032872-6\nISBN 978 83 941229 1 1'),['9780140328721','9788394122911']);
 assert.deepEqual(isbnCandidates('ISBN 0-8044-2957-X'),['9780804429573']);
});
test('OCR never guesses digits, accepts a bad checksum, or extracts from a longer number',()=>{
 assert.deepEqual(isbnCandidates('9780140328722\n19780140328721\n978O140328721\n1234567890'),[]);
});
test('multiple editions remain separate for explicit selection',()=>{
 assert.deepEqual(isbnCandidates('ISBN 9780140328721\nISBN 9788394122911'),['9780140328721','9788394122911']);
});
