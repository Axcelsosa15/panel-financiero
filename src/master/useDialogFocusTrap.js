import { useEffect } from "react";
/** Trap Tab in an active custom modal. Native dialog editors already manage focus. */
export function useDialogFocusTrap(open,ref){
 useEffect(()=>{
  if(!open)return;
  const node=ref.current;if(!node)return;
  const previous=document.activeElement;
  const tabbable=()=>[...node.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=="hidden"&&el.tabIndex>=0);
  const onKey=e=>{
   if(e.key!=="Tab")return;
   const elements=tabbable();if(!elements.length){e.preventDefault();return;}
   const first=elements[0],last=elements.at(-1),active=document.activeElement;
   if(!node.contains(active)||(!e.shiftKey&&active===last)||(e.shiftKey&&active===first)){e.preventDefault();(e.shiftKey?last:first).focus();}
  };
  document.addEventListener("keydown",onKey,true);
  return ()=>{document.removeEventListener("keydown",onKey,true);if(previous?.isConnected&&!node.contains(previous))requestAnimationFrame(()=>previous.focus({preventScroll:true}));};
 },[open,ref]);
}
