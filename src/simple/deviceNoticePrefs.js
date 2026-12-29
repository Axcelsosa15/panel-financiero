import { REGLAS } from "../pushClient.js";
const URGENT=new Set(["umbral-100","mes-exceso","gasto-grande","deuda-vence"]);
const DAILY=new Set(["manana","manana-baja"]);
export const MODOS_AVISOS=[
 {id:"urgent",title:"Solo lo urgente",detail:"Vencimientos, gasto grande y exceso del día o mes."},
 {id:"daily",title:"Resumen diario",detail:"Resumen de mañana y recordatorio de cierre."},
 {id:"custom",title:"Personalizar",detail:"Elige cada aviso por separado."},
];
/** A quick mode changes only documented switches; keep any unknown future
 * fields in a previously registered subscription intact. */
export function reglasDelModo(mode,current={}){
 if(mode==="custom")return {...current};
 const enabled=mode==="urgent"?URGENT:mode==="daily"?DAILY:null;
 return enabled?{...current,...Object.fromEntries(REGLAS.map(r=>[r.id,enabled.has(r.id)]))}:{...current};
}
export function modoDeReglas(rules){
 if(!rules)return "custom";
 for(const mode of ["urgent","daily"]){
  const esperado=reglasDelModo(mode);
  if(REGLAS.every(r=>Boolean(rules[r.id])===esperado[r.id]))return mode;
 }
 return "custom";
}
/** Status never calls an OS/browser API and never claims delivery. */
export function estadoDispositivo(estado,reglas,reglasSinLeer=false){
 if(estado?.soportado!==true)return {label:"No disponible",detail:"Este navegador no admite Web Push. Los avisos dentro del panel siguen disponibles.",tone:"neutral"};
 if(estado.esIOS&&!estado.instalado)return {label:"No disponible aún",detail:"En iPhone, agrega el panel a inicio y ábrelo desde el icono (iOS 16.4+).",tone:"neutral"};
 if(estado.permiso==="denied")return {label:"Permiso denegado",detail:"El sistema bloqueó los avisos. Ajusta permisos desde este dispositivo.",tone:"error"};
 if(estado.suscrito===true&&reglas&&estado.conSesion&&estado.permiso==="granted")return {label:"Activo · entrega sin comprobar",detail:"El registro de este aparato está confirmado. La recepción de un aviso aún no se comprobó.",tone:"ok"};
 if(reglasSinLeer)return {label:"Error temporal",detail:"Existe una suscripción local, pero no pudimos confirmar su registro ni leer las reglas.",tone:"error"};
 if(!estado.conSesion)return {label:"Pendiente de verificación",detail:"Conecta tu cuenta para comprobar la suscripción de este dispositivo.",tone:"neutral"};
 if(estado.permiso!=="granted")return {label:"Sin permiso aún",detail:"Activa desde este dispositivo cuando quieras recibir avisos del sistema.",tone:"neutral"};
 if(estado.suscrito==null)return {label:"Pendiente de verificación",detail:"No hay confirmación de la suscripción. Revisa el estado; no implica que el envío haya fallado.",tone:"neutral"};
 return {label:"No activado",detail:"No hay una suscripción en este aparato. Puedes activarla cuando quieras.",tone:"neutral"};
}
