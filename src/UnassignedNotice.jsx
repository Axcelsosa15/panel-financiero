import {noticeForUnassigned,useNoticeVisibility} from "./noticeCenter.js";
import NoticeControls from "./NoticeControls.jsx";
export default function UnassignedNotice({state,className,href,children}) {
  const count=state.accounts?.withoutAccount||0,notice=noticeForUnassigned(state),visibility=useNoticeVisibility(notice,state);
  if(!count)return null;
  return <div className={className} role="alert">
    {visibility.hidden?<span>{count} {count===1?"movimiento sin cuenta. No se incluye":"movimientos sin cuenta. No se incluyen"} en los saldos.</span>:children}
    <div className="pf-notice-inline-actions"><a className="s-link" href={href}>Asignar cuenta</a>
    <NoticeControls notice={notice} visibility={visibility}/></div>
  </div>;
}
