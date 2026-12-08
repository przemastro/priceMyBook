import React, {useEffect, useRef, useState} from 'react';
import {Mic, Sparkles, Square} from 'lucide-react';
import {isQuickNext, voiceActions} from './voice-actions.js';

const sampleRate = 24000;
const voiceLabels = {
 opening: 'Łączę rozmowę…',
 waiting: 'Możesz mówić',
 listening: 'Słucham Cię',
 processing: 'Przetwarzam polecenie…',
 speaking: 'Odpowiadam'
};
function send(socket, message) {
 if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function stopPlayback(session, report = false) {
 const {context, lastItem, sounds} = session;
 if (report && lastItem) {
  const played = Math.max(0, Math.min(context.currentTime, session.playUntil) - lastItem.start);
  send(session.socket, {type: 'truncate', itemId: lastItem.id, ms: Math.floor(played * 1000)});
 }
 for (const source of sounds) source.stop();
 sounds.clear();
 session.playUntil = 0;
 session.lastItem = null;
}

function play(session, delta, itemId, onDrained) {
 const bytes = Uint8Array.from(atob(delta), char => char.charCodeAt(0));
 if (!bytes.length || bytes.length % 2) return false;
 const {context, sounds} = session;
 const samples = new DataView(bytes.buffer);
 const buffer = context.createBuffer(1, bytes.length / 2, sampleRate);
 const values = buffer.getChannelData(0);
 for (let i = 0; i < values.length; i++) values[i] = samples.getInt16(i * 2, true) / 32768;
 const source = context.createBufferSource();
 source.buffer = buffer;
 source.connect(context.destination);
 const start = Math.max(context.currentTime + 0.025, session.playUntil);
 if (session.lastItem?.id !== itemId) session.lastItem = {id: itemId, start};
 session.playUntil = start + buffer.duration;
 sounds.add(source);
 source.onended = () => {
  const wasPlaying = sounds.delete(source);
  source.disconnect();
  if (wasPlaying && !sounds.size) onDrained();
 };
 source.start(start);
 return true;
}

function dispose(session) {
 if (!session) return;
 clearTimeout(session.timeout);
 session.controller.abort();
 for (const [id, receive] of session.speechListeners) receive({type:'speech_done', id, completed:false});
 session.stream?.getTracks().forEach(track => track.stop());
 if (session.socket?.readyState < WebSocket.CLOSING) session.socket.close();
 stopPlayback(session);
 session.context.close().catch(() => {});
}

function QuickNext({onCommand}) {
 const [listening, setListening] = useState(false);
 const [message, setMessage] = useState('');
 const active = useRef(null);
 const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;

 useEffect(() => () => {
  if (!active.current) return;
  const {recognition, controller} = active.current;
  active.current = null;
  controller.abort();
  recognition.abort();
 }, []);

 function listen() {
  if (active.current) return;
  const recognition = new Recognition();
  const controller = new AbortController();
  active.current = {recognition, controller};
  recognition.lang = 'pl-PL';
  setMessage('');
  setListening(true);

  recognition.onresult = async event => {
   if (controller.signal.aborted || active.current?.recognition !== recognition) return;
   const transcript = event.results[event.resultIndex][0].transcript;
   if (!isQuickNext(transcript)) {
    setMessage('Powiedz „dalej” lub użyj przycisku na ekranie.');
    return;
   }
   try {
    await onCommand({action: 'next'}, controller.signal);
   } catch {
    if (!controller.signal.aborted) setMessage('Użyj przycisku „Dalej” na ekranie.');
   }
  };
  recognition.onerror = () => {
   if (!controller.signal.aborted) setMessage('Nie udało się rozpoznać polecenia. Użyj przycisku na ekranie.');
  };
  recognition.onend = () => {
   if (active.current?.recognition !== recognition) return;
   active.current = null;
   setListening(false);
  };
  try {
   recognition.start();
  } catch {
   active.current = null;
   setListening(false);
   setMessage('Rozpoznawanie mowy jest niedostępne. Użyj przycisku na ekranie.');
  }
 }

 if (!Recognition) return null;
 return <div>
  <button type="button" className="voice-button" disabled={listening} onClick={listen}>
   <Mic size={16}/>{listening ? 'Słucham…' : 'Powiedz „dalej”'}
  </button>
  <p role="status">{message}</p>
 </div>;
}

export default function VoiceGuide({onCommand,onReady,startLabel,quickNext}) {
 const [phase, setPhase] = useState('idle');
 const [activity, setActivity] = useState('waiting');
 const [caption, setCaption] = useState('');
 const [error, setError] = useState('');
 const [guidedAudio, setGuidedAudio] = useState(false);
 const guidedAudioRef = useRef(false);
 const speakers = useRef(new Set());
 const active = useRef(null);
 const command = useRef(onCommand);
 command.current = onCommand;

 function close(message = '') {
  const session = active.current;
  active.current = null;
  dispose(session);
  setPhase('idle');
  if (message) setError(message);
  if (session) window.dispatchEvent(new Event('aestilibrum:notifications'));
 }

 useEffect(() => {
  const pageHide = () => close();
  const onGuidedAudio = event => {
   const {id,active:playing}=event.detail;
   if(playing)speakers.current.add(id);
   else speakers.current.delete(id);
   const suspended = speakers.current.size>0;
   if(guidedAudioRef.current===suspended)return;
   guidedAudioRef.current = suspended;
   setGuidedAudio(suspended);
   const session = active.current;
   if (suspended && session) stopPlayback(session, true);
  };
  const onSpeak = event => {
   const session = active.current;
   if (!session?.ready || session.socket.readyState !== WebSocket.OPEN) return;
   const {request, receive, attach} = event.detail;
   event.preventDefault();
   session.speechListeners.set(request.id, receive);
   attach(() => session.speechListeners.delete(request.id), () => send(session.socket,{type:'speech_cancel',id:request.id}));
   send(session.socket, request);
  };
  window.addEventListener('aestilibrum:speak', onSpeak);
  window.addEventListener('aestilibrum:guided-audio', onGuidedAudio);
  window.addEventListener('pagehide', pageHide);
  return () => {
   window.removeEventListener('pagehide', pageHide);
   window.removeEventListener('aestilibrum:speak', onSpeak);
   window.removeEventListener('aestilibrum:guided-audio', onGuidedAudio);
   const session = active.current;
   active.current = null;
   dispose(session);
  };
 }, []);

 async function runTools(session, calls) {
  for (const call of calls) {
   if (active.current !== session) break;
   let text;
   try {
    const args = JSON.parse(call.args);
    text = args.action === 'confirm_archive' && calls.length !== 1
     ? 'Potwierdź przeniesienie do kosza osobnym poleceniem.'
     : voiceActions.includes(args.action)
     ? await command.current({action: args.action, isbn: typeof args.isbn === 'string' ? args.isbn.slice(0, 30) : '', condition:typeof args.condition==='string'?args.condition.slice(0,30):'', title:typeof args.title==='string'?args.title.slice(0,250):'', period:typeof args.period==='string'?args.period.slice(0,16):'', collection:typeof args.collection==='string'?args.collection.slice(0,80):''}, session.controller.signal)
     : 'Ta akcja jest niedostępna.';
   } catch (problem) {
    text = problem.message || 'Nie udało się wykonać polecenia.';
   }
   if (active.current === session) send(session.socket, {type: 'tool', id: call.id, text});
  }
 }

 async function start() {
  if (active.current) return;
  const Audio = window.AudioContext ?? window.webkitAudioContext;
  if (!Audio || !window.AudioWorkletNode || !navigator.mediaDevices?.getUserMedia) {
   setError('Rozmowa głosowa jest niedostępna w tej przeglądarce.');
   return;
  }
  let session;
  setError('');
  setCaption('');
  setPhase('opening');
  try {
   const context = new Audio({sampleRate});
   session = {context, controller: new AbortController(), sounds: new Set(), speechListeners:new Map(), playUntil: 0, activity: 'waiting'};
   const showActivity = state => {
    session.activity = state;
    if (!session.sounds.size) setActivity(state);
   };
   active.current = session;
   const resumed = context.resume();
   resumed.catch(() => {});
   session.stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, channelCount: 1}});
   if (active.current !== session) {
    session.stream.getTracks().forEach(track => track.stop());
    return;
   }
   await resumed;
   if (context.sampleRate !== sampleRate) throw new Error('Przeglądarka nie obsługuje formatu dźwięku rozmowy.');
   await context.audioWorklet.addModule('/voice-microphone.js');
   if (active.current !== session) return;
   const microphone = new AudioWorkletNode(context, 'estilibrum-microphone');
   const source = context.createMediaStreamSource(session.stream);
   const mute = context.createGain();
   mute.gain.value = 0;
   source.connect(microphone).connect(mute).connect(context.destination);
   const address = new URL('/api/voice/live', window.location.href);
   address.protocol = address.protocol === 'https:' ? 'wss:' : 'ws:';
   const socket = new WebSocket(address);
   session.socket = socket;
   session.timeout = setTimeout(() => close('Rozmowa nie połączyła się na czas. Spróbuj ponownie.'), 14000);
   microphone.port.onmessage = event => {
    if (!guidedAudioRef.current && session.ready && socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 64 * 1024) socket.send(event.data);
   };
   socket.onmessage = event => {
    if (active.current !== session) return;
    const message = JSON.parse(event.data);
    if (message.type === 'speech_audio' || message.type === 'speech_done') {
     session.speechListeners.get(message.id)?.(message);
    } else if (message.type === 'ready') {
     clearTimeout(session.timeout);
     session.ready = true;
     showActivity('waiting');
     setPhase('live');
     onReady?.();
    } else if (message.type === 'audio') {
     if (!guidedAudioRef.current && play(session, message.delta, message.itemId, () => {
      if (active.current === session) setActivity(session.activity);
     })) setActivity('speaking');
    } else if (message.type === 'interrupt') {
     stopPlayback(session, true);
     showActivity('listening');
    } else if (message.type === 'activity') showActivity(message.state);
    else if (message.type === 'caption') setCaption(message.text);
    else if (message.type === 'tools') void runTools(session, message.calls);
    else if (message.type === 'ended') close(message.message);
   };
   socket.onclose = () => {
    if (active.current === session) close(session.ready
     ? 'Rozmowa została rozłączona.'
     : 'Nie udało się uruchomić rozmowy. Sprawdź dostęp do AI w zakładce Konto i spróbuj ponownie.');
   };
  } catch (problem) {
   if (active.current === session || !session) {
    close(problem.name === 'NotAllowedError' ? 'Zezwól aplikacji na użycie mikrofonu.' : problem.message);
   }
  }
 }

 const status = phase === 'live' ? activity : phase;
 return <section className="voice-guide" aria-label="Asystent głosowy">
  <button type="button" className="voice-button" aria-describedby={startLabel&&phase==='idle'?'voice-photo-consent':undefined} disabled={guidedAudio && phase === 'idle'} onClick={phase === 'idle' ? start : () => close()}>
   {phase === 'idle' ? <span className="assistant-icon"><Sparkles size={21}/></span> : <Square size={16}/>}
   {phase === 'idle' ? <span className="voice-button-label"><small>Tryb AI</small><strong>{startLabel||'Rozpocznij rozmowę'}</strong></span> : 'Zakończ rozmowę'}
  </button>
  <div role="status" aria-atomic="true">
   {phase !== 'idle' && <div className="voice-status" data-activity={status}>
    <span className="voice-cloud" aria-hidden="true"><i/><i/><i/><i/><i/></span>
    <small>{guidedAudio ? 'Trwają oględziny z asystentem' : voiceLabels[status]}</small>
   </div>}
  </div>
  {quickNext && phase === 'idle' && !guidedAudio && <QuickNext onCommand={(...args) => command.current(...args)}/>}
  {caption && <p>{caption}</p>}
  {error && <p role="alert">{error}</p>}
 </section>;
}
