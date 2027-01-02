/** New cross-kind civil-month collision: preserve both snapshots rather than
 * silently moving a historical movement into a planned book (or vice versa).
 * Legacy duplicate books already present in a snapshot stay readable. */
export function protectCivilMonthConflict(base,local,remote,merged) {
  if (!Array.isArray(base?.months) || !Array.isArray(merged?.months)) return;
  const civil = row => Number.isInteger(row?.year) && Number.isInteger(row?.month)
    && row.month>=1&&row.month<=12 ? `${row.year}-${String(row.month).padStart(2,"0")}` : null;
  const grouped = model => {
    const groups=new Map();
    for(const row of model?.months||[]){
      const key=civil(row);if(!key)continue;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(row);
    }
    return groups;
  };
  const old=grouped(base), here=grouped(local), there=grouped(remote);
  for(const [key,rows] of grouped(merged)){
    if(rows.length<2 || (old.get(key)||[]).length>1)continue;
    const l=here.get(key)||[],r=there.get(key)||[];
    // A duplicate already present on either side is legacy, not proof this
    // merge introduced a conflict. Do not repair historical books by guessing.
    if(l.length!==1||r.length!==1)continue;
    if(!["plan","history"].includes(l[0].kind)||!["plan","history"].includes(r[0].kind)||l[0].kind===r[0].kind)continue;
    if(!rows.some(row=>row.kind==="plan")||!rows.some(row=>row.kind==="history"))continue;
    throw Object.assign(new Error(`Hay un libro del plan y otro de Historial para ${key} en dos aparatos. No se combinaron tus datos. Descarga un respaldo y revisa ese mes antes de sincronizar.`), {code:"PANEL_SYNC_CIVIL_MONTH_CONFLICT"});
  }
}
