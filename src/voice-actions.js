export const voiceActions = [
 'help', 'resume', 'start', 'scan', 'find_isbn', 'next', 'back', 'analyze_photos', 'condition_result', 'confirm_condition', 'repeat_photos', 'prices', 'result', 'save', 'open_book',
 'collection', 'finance', 'archive_book', 'confirm_archive', 'cancel_archive', 'prepare_listing', 'publish_listing', 'create_collection', 'move_book'
];

export function isQuickNext(transcript) {
 return /^dalej[.!?]*$/i.test(transcript.trim());
}
