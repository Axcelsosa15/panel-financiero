import {useRef,useState} from "react";
/** A user gesture cannot enter the same submit handler twice in one React turn.
 * The form retains its draft if the action fails. App displays save errors. */
export function useSubmitLock(){
 const lock=useRef(false);
 const [busy,setBusy]=useState(false);
 async function run(action){
  if(lock.current)return;
  lock.current=true;setBusy(true);
  try{return await action();}
  finally{lock.current=false;setBusy(false);}
 }
 return {busy,run};
}
