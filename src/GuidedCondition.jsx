import React,{useEffect,useImperativeHandle,useRef,useState} from 'react';
import {speak} from './cedar-speech.js';
import {Camera} from 'lucide-react';
import {requiredPhotoSlots} from './condition-analysis.js';

const prompts = {
 front: 'Pokaż przód okładki i przytrzymaj książkę nieruchomo.',
 spine: 'Obróć książkę. Pokaż cały grzbiet i przytrzymaj książkę nieruchomo.',
 pages: 'Otwórz książkę, powoli przewróć kilka kartek i przytrzymaj książkę otwartą.',
};

function wait(ms, signal) {
 return new Promise(resolve => {
  function finish() {
   clearTimeout(timer);
   signal.removeEventListener('abort', finish);
   resolve();
  }
  const timer = setTimeout(finish, ms);
  signal.addEventListener('abort', finish, {once:true});
 });
}

function takePhoto(video, slot) {
 if (!video.videoWidth || !video.videoHeight || video.readyState < 2) {
  throw new Error('Brak obrazu z aparatu. Otwórz aparat ponownie.');
 }
 const scale = Math.min(1, 1440 / Math.max(video.videoWidth, video.videoHeight));
 const canvas = document.createElement('canvas');
 canvas.width = Math.round(video.videoWidth * scale);
 canvas.height = Math.round(video.videoHeight * scale);
 canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
 return new Promise((resolve, reject) => {
  canvas.toBlob(blob => {
   if (!blob || blob.size > 1100000) reject(new Error('Nie udało się zapisać ujęcia z aparatu.'));
   else resolve({slot, blob, savedAt:new Date().toISOString()});
  }, 'image/jpeg', 0.8);
 });
}

export default function GuidedCondition({blocked, busy, onAnalyze, onRestart, onActive, autoStart, controls}) {
 const [phase, setPhase] = useState('idle');
 const [prompt, setPrompt] = useState('');
 const [countdown, setCountdown] = useState(null);
 const [error, setError] = useState('');
 const [retakes, setRetakes] = useState([]);
 const video = useRef(null);
 const run = useRef(null);
 const frames = useRef([]);

 useEffect(() => {
  const cancel = () => run.current?.abort();
  window.addEventListener('pagehide', cancelForUser);
  return () => {
   window.removeEventListener('pagehide', cancelForUser);
   cancel();
  };
 }, []);

 async function start(slots) {
  if (run.current || blocked) return;
  const controller = new AbortController();
  const signal = controller.signal;
  run.current = controller;
  onActive(true);
  let stream;
  let held = false;
  function stopCamera() {
   stream?.getTracks().forEach(track => track.stop());
   if (video.current) video.current.srcObject = null;
  }
  signal.addEventListener('abort', stopCamera, {once:true});
  try {
   setError('');
   setPrompt('Otwieram tylny aparat…');
   setPhase('camera');
   onRestart();
   if (!navigator.mediaDevices?.getUserMedia) throw new Error('Podgląd aparatu jest niedostępny w tej przeglądarce.');
   stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920}},audio:false});
   signal.throwIfAborted();
   const preview = video.current;
   preview.srcObject = stream;
   await preview.play();
   signal.throwIfAborted();
   window.dispatchEvent(new CustomEvent('aestilibrum:guided-audio', {detail:{id:controller,active:true}}));
   held = true;
   const nextFrames = new Map(frames.current.map(photo => [photo.slot, photo]));
   for (const slot of slots) {
    const prompt = prompts[slot];
    setPrompt(prompt);
    const spoken = await speak(prompt, signal);
    const seconds = slot === 'pages' ? 6 : 4;
    for (let second = spoken ? seconds : seconds + 4; second > 0; second--) {
     signal.throwIfAborted();
     setCountdown(second);
     await wait(1000, signal);
    }
    signal.throwIfAborted();
    const photo = await takePhoto(preview, slot);
    setCountdown(null);
    nextFrames.set(slot, photo);
   }
   signal.throwIfAborted();
   frames.current = [...nextFrames.values()];
   stopCamera();
   setPhase('analyzing');
   setPrompt('Sprawdzam ujęcia i widoczne wady…');
   const result = await onAnalyze(frames.current, signal);
   signal.throwIfAborted();
   setRetakes(result.retakes);
   setPhase('result');
   const message=result.text+(autoStart&&result.retakes.length?' Powiedz: powtórz ujęcia.':'');
   setPrompt(message);
   await speak(message, signal);
  } catch (problem) {
   if (!signal.aborted) {
    setPhase('idle');
    setError(problem.name === 'NotAllowedError' ? 'Zezwól aplikacji na użycie aparatu lub wybierz tryb „Dodaj zdjęcia”.' : problem.message);
   }
  } finally {
   stopCamera();
   if (held) window.dispatchEvent(new CustomEvent('aestilibrum:guided-audio', {detail:{id:controller,active:false}}));
   run.current = null;
   onActive(false);
   if (!signal.aborted) setCountdown(null);
  }
 }

 function begin() {
  frames.current = [];
  setRetakes([]);
  void start(requiredPhotoSlots);
 }

 useImperativeHandle(controls,()=>({
  repeat(){
   if(run.current||blocked||!retakes.length)return false;
   void start(retakes);
   return true;
  }
 }));
 const autoStarted=useRef(false);
 useEffect(()=>{
  if(autoStart&&!blocked&&!busy&&!autoStarted.current){autoStarted.current=true;begin();}
 },[autoStart,blocked,busy]);

 function cancelForUser() {
  run.current?.abort();
  setCountdown(null);
  setPhase('idle');
 }

 const active = phase === 'camera' || phase === 'analyzing';
 return <section className="guided-condition" aria-label="Oględziny z asystentem">
  <video ref={video} hidden={phase !== 'camera'} autoPlay muted playsInline aria-label="Podgląd tylnego aparatu"/>
  {phase === 'idle' && <p>Asystent podpowie, co pokazać. Aparat sam pobierze ujęcia do analizy.</p>}
  {phase !== 'idle' && <p role="status">{prompt}</p>}
  {phase === 'idle' && blocked && <p className="fineprint">{blocked}</p>}
  {countdown !== null && <p className="guided-countdown">Zdjęcie za {countdown} s</p>}
  {error && <p role="alert" className="alert">{error}</p>}
  {active ? <button type="button" className="secondary" onClick={cancelForUser}>Przerwij oględziny</button> :
   retakes.length > 0 && phase === 'result' ?
    <button type="button" className="primary" disabled={!!blocked || busy} onClick={() => start(retakes)}><Camera size={18}/>Powtórz wskazane ujęcia</button> :
    <button type="button" className={phase === 'result' ? 'secondary' : 'primary'} disabled={!!blocked || busy} onClick={begin}><Camera size={18}/>{phase === 'result' ? 'Rozpocznij nowe oględziny' : 'Uruchom aparat'}</button>}
 </section>;
}
