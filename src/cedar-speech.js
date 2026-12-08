const fixed = new Set([
 'Pokaż aparatowi kod kreskowy ISBN.',
 'Pokaż przód okładki i przytrzymaj książkę nieruchomo.',
 'Obróć książkę. Pokaż cały grzbiet i przytrzymaj książkę nieruchomo.',
 'Otwórz książkę, powoli przewróć kilka kartek i przytrzymaj książkę otwartą.',
]);
const cacheName = 'cedar-aestilibrum-v1';

function wav(chunks) {
 const parts = chunks.map(chunk => Uint8Array.from(atob(chunk), char => char.charCodeAt(0)));
 const size = parts.reduce((sum, part) => sum + part.length, 0);
 const header = new DataView(new ArrayBuffer(44));
 header.setUint32(0, 0x52494646);
 header.setUint32(4, 36 + size, true);
 header.setUint32(8, 0x57415645);
 header.setUint32(12, 0x666d7420);
 header.setUint32(16, 16, true);
 header.setUint16(20, 1, true);
 header.setUint16(22, 1, true);
 header.setUint32(24, 24000, true);
 header.setUint32(28, 48000, true);
 header.setUint16(32, 2, true);
 header.setUint16(34, 16, true);
 header.setUint32(36, 0x64617461);
 header.setUint32(40, size, true);
 return new Blob([header.buffer, ...parts], {type:'audio/wav'});
}

function playRecording(recording, signal) {
 if (signal.aborted) return Promise.resolve(false);
 const url = URL.createObjectURL(recording);
 return new Promise(resolve => {
  const audio = new Audio(url);
  const timeout = setTimeout(() => finish(false),60000);
  const finish = spoken => {
   clearTimeout(timeout);
   audio.onended = null;
   audio.onerror = null;
   signal.removeEventListener('abort', cancel);
   audio.pause();
   URL.revokeObjectURL(url);
   resolve(spoken);
  };
  const cancel = () => finish(false);
  signal.addEventListener('abort', cancel, {once:true});
  audio.onended = () => finish(true);
  audio.onerror = cancel;
  audio.play().catch(cancel);
 });
}

function requestSpeech(text, signal) {
 const id = crypto.randomUUID();
 return new Promise(resolve => {
  const chunks = [];
  let socket;
  let detach, cancelRemote, settled=false;
  const finish = completed => {
   if(settled)return;
   settled=true;
   clearTimeout(timer);
   signal.removeEventListener('abort', cancel);
   detach?.();
   if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
   resolve(completed && chunks.length ? wav(chunks) : null);
  };
  const cancel = () => {if(!settled)cancelRemote?.();finish(false);};
  const receive = message => {
   if (message.id !== id) return;
   if (message.type === 'speech_audio') chunks.push(message.delta);
   if (message.type === 'speech_done') finish(message.completed);
  };
  const timer = setTimeout(cancel, 23000);
  signal.addEventListener('abort', cancel, {once:true});
  const request = {type:'speak', id, text};
  const bridge = {request, receive, attach: (cleanup, cancelRequest) => {detach = cleanup;cancelRemote = cancelRequest;}};
  const handled = !window.dispatchEvent(new CustomEvent('aestilibrum:speak',{detail:bridge,cancelable:true}));
  if (handled) return;
  const address = new URL('/api/voice/live', location.href);
  address.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(address);
  socket.onmessage = event => {
   const message = JSON.parse(event.data);
   if (message.type === 'ready') socket.send(JSON.stringify(request));
   else receive(message);
  };
  socket.onerror = cancel;
  socket.onclose = cancel;
 });
}

export async function speak(text, signal) {
 if (signal.aborted) return false;
 try {
  let cache, cacheKey;
  if (fixed.has(text) && window.caches) {
   cacheKey = new URL('/__voice-cache/cedar/' + encodeURIComponent(text), location.href).href;
   cache = await caches.open(cacheName).catch(() => null);
   const saved = await cache?.match(cacheKey).catch(() => null);
   if (saved) return playRecording(await saved.blob(), signal);
  }
  if (signal.aborted) return false;
  const recording = await requestSpeech(text.slice(0, 800), signal);
  if (!recording || signal.aborted) return false;
  if (cache) void cache.put(cacheKey,new Response(recording)).catch(() => {});
  return playRecording(recording,signal);
 } catch {
  return false;
 }
}
