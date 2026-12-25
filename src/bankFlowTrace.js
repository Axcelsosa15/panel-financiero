/** Read-only drill-down over verified bankFlow rows. No financial recomputation. */
const key = value => String(value);
const isTransfer = row => row.direction === "transfer-in" || row.direction === "transfer-out";
export const movementHref = row => row?.monthLinkAvailable!==false && Number.isSafeInteger(row?.monthId) && row.monthId > 0 &&
  Number.isSafeInteger(row?.id) && row.id > 0 ? `#/mes/${row.monthId}#mov-${row.id}` : null;
const newestFirst = (a,b) => String(b.date??"").localeCompare(String(a.date??"")) || key(b.id).localeCompare(key(a.id),undefined,{numeric:true});

export function createBankFlowTrace(data) {
  const accounts = new Map(data.accounts.map(account => [key(account.id),account]));
  const institutions = new Map(data.institutions.map(inst => [key(inst.id),inst.name]));
  const periodRows = {actual:[],future:[]};
  const groups = {actual:new Map(),future:new Map()};
  for(const account of data.accounts) for(const [period,rows] of [["actual",account.transactions],["future",account.futureTransactions]]) {
    for(const row of rows) {
      periodRows[period].push(row);
      if(isTransfer(row)) {
        const group=groups[period].get(key(row.groupId))||{};
        group[row.direction==="transfer-out"?"out":"in"]=row;
        groups[period].set(key(row.groupId),group);
      }
    }
  }
  const accountName=id=>accounts.get(key(id))?.name||(id==null?"Sin cuenta":"Cuenta no disponible");
  const institutionName=id=>{
    const account=accounts.get(key(id));
    return account?.institutionId==null?"Sin institución":institutions.get(key(account.institutionId))||"Institución no disponible";
  };
  const view=(row,period,{internal=false,unattributed=false}={})=>{
    const group=isTransfer(row)?groups[period].get(key(row.groupId)):null;
    return {...row, direction:internal?"internal-transfer":row.direction,
      accountName:unattributed?(row.accountId==null?"Sin cuenta":"Cuenta no disponible"):accountName(row.accountId),institutionName:unattributed?"Sin institución verificada":institutionName(row.accountId),
      from:group?.out?{id:group.out.accountId,name:accountName(group.out.accountId),institution:institutionName(group.out.accountId)}:null,
      to:group?.in?{id:group.in.accountId,name:accountName(group.in.accountId),institution:institutionName(group.in.accountId)}:null,
      records:group?.out&&group?.in?[group.out,group.in]:[row]};
  };
  function scope({accountIds=null,unattributed=false,period="actual",direction="all"}={}) {
    if(!periodRows[period])return [];
    const selected=accountIds==null?null:new Set(accountIds.map(key));
    const rows=unattributed?(period==="actual"?data.unattributed.transactions:data.unattributed.futureTransactions):
      periodRows[period].filter(row=>!selected||selected.has(key(row.accountId)));
    const result=[],seen=new Set();
    for(const row of rows) {
      if(direction!=="all"&&row.direction!==direction)continue;
      if(direction==="all"&&!unattributed&&isTransfer(row)) {
        const group=groups[period].get(key(row.groupId));
        const internal=group?.out&&group?.in&&(!selected||selected.has(key(group.out.accountId))&&selected.has(key(group.in.accountId)));
        if(internal) {
          if(seen.has(key(row.groupId)))continue;
          seen.add(key(row.groupId));
          result.push(view(group.out,period,{internal:true}));
          continue;
        }
      }
      result.push(view(row,period,{unattributed}));
    }
    return result.sort(newestFirst);
  }
  function edge(edge,mode,period="actual") {
    if(!groups[period])return [];
    const byInstitution=mode==="institution";
    return [...groups[period].values()].filter(group=>{
      if(!group.out||!group.in)return false;
      const a=accounts.get(key(group.out.accountId)),b=accounts.get(key(group.in.accountId));
      return byInstitution? a?.institutionId!=null&&b?.institutionId!=null&&key(a.institutionId)===key(edge.fromInstitutionId)&&key(b.institutionId)===key(edge.toInstitutionId):
        key(group.out.accountId)===key(edge.fromAccountId)&&key(group.in.accountId)===key(edge.toAccountId);
    }).map(group=>({...view(group.out,period),direction:"verified-transfer"})).sort(newestFirst);
  }
  return {scope,edge};
}
