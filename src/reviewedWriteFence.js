// Native browser confirmations suspend the current renderer. A completed
// localStorage write in a peer can still be invisible when it resumes.
// This bounded, same-origin peer check complements persisted target evidence;
// it is NOT an atomic cross-tab lock and never sends ledger records or writes.
import { STORAGE_KEY } from "./storageSafety.js";
const channelName=STORAGE_KEY+".reviewed-write-fence";
const markerKey=STORAGE_KEY+".household-generation";
const WAIT_MS=80;
const pending=new Map();
let channel=null,client=false;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const digest=async(nonce,value)=>{
  const bytes=new TextEncoder().encode(JSON.stringify([nonce,value]));
  const hash=await globalThis.crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
};
async function stamp(nonce){
  try{
    const raw=localStorage.getItem(STORAGE_KEY),generation=localStorage.getItem(markerKey);
    const [model,household]=await Promise.all([digest(nonce,raw),digest(nonce,generation)]);
    return {model,household};
  }catch{return null;}
}
const validNonce=nonce=>typeof nonce==="string"&&nonce.length<=100;
const validStamp=value=>value&&/^[a-f0-9]{64}$/.test(value.model)&&/^[a-f0-9]{64}$/.test(value.household);
export function installReviewedWriteFence(){
  client=true;
  let current;
  try{
    if(typeof BroadcastChannel==="function"&&globalThis.crypto?.subtle){
      current=new BroadcastChannel(channelName);channel=current;
      current.onmessage=async({data})=>{
        if(!validNonce(data?.nonce))return;
        if(data.type==="probe"){
          const value=await stamp(data.nonce);
          if(value&&channel===current)try{current.postMessage({type:"reply",nonce:data.nonce,value});}catch{/* channel closed */}
        }else if(data.type==="reply"&&validStamp(data.value)){
          pending.get(data.nonce)?.push(data.value);
        }
      };
    }
  }catch{/* Storage event plus bounded task wait remains the fallback. */}
  return ()=>{
    if(channel===current)channel=null;
    client=false;current?.close();
  };
}
export async function yieldReviewedWriteTurn(){
  // Node and HTTP writes do not consume the browser's cached Pages model.
  if(!client){await pause(0);return;}
  const current=channel;
  if(!current){await pause(WAIT_MS);return;}
  const nonce=globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random()}`,replies=[];
  pending.set(nonce,replies);
  try{
    try{current.postMessage({type:"probe",nonce});}catch{/* closed or blocked */}
    await pause(WAIT_MS);
    if(!replies.length)return;
    const local=await stamp(nonce);
    if(!local||replies.some(reply=>reply.household!==local.household))throw Error("El hogar cambió. Revisa el movimiento; no se cambió nada.");
    if(replies.some(reply=>reply.model!==local.model))throw Error("Uno o más movimientos cambiaron. Revisa la selección; no se cambió nada.");
  }finally{pending.delete(nonce);}
}
