/** Typed single-row exports must not invert the sign of a bank fee. */
import assert from 'node:assert/strict';
import {leerCsv,reconocer,ordenFechas,leerFilas} from '../src/banco/csv.js';
const parse=(csv,{alReves=false}={})=>{const h=reconocer(leerCsv(csv));return leerFilas(h.datos,{columnas:h.columnas,orden:ordenFechas(h.datos.map(f=>f.celdas[h.columnas.fecha])),alReves});};
const typed=(lines)=>'Date,Description,Amount,Type\n'+lines.join('\n');
const fee='12/24/2026,MONTHLY FEE,0.29,Debit',deposit='12/23/2026,DEPOSIT,1.00,Credit';
const signed=(csv,expected,options)=>{const r=parse(csv,options);assert.deepEqual(r.filas.map(x=>x.centavos),expected);assert.equal(r.malas.length,0);assert.equal(r.sinSigno,false);return r;};
const one=signed(typed([fee]),[-29]);
const two=signed(typed([fee,deposit]),[-29,100]);assert.equal(one.filas[0].ref,two.filas[0].ref,'same bank row identity regardless of subset size');
signed(typed(['12/24/2026,REFUND,0.29,Credit']),[29]);
signed(typed(['12/24/2026,FEE,0.29,Fee']),[-29]);
signed('Fecha;Descripción;Monto;Tipo\n24/12/2026;CUOTA;0,29;Débito',[-29]);
signed('Fecha;Descripción;Monto;Tipo\n24/12/2026;DEVOLUCIÓN;0,29;Crédito',[29]);
signed('Fecha;Descripción;Monto;Tipo\n24/12/2026;CUOTA;1.234,56;Comisión',[-123456]);
signed(typed(['12/24/2026,FEE,-0.29,DEBIT_CARD','12/23/2026,WAGES,100.00,ACH_CREDIT']),[-29,10000]);
signed(typed(['12/24/2026,FEE,+0.29,Debit','12/23/2026,WAGES,-100.00,Credit']),[-29,10000],{alReves:true});
signed('Date,Description,Debit,Credit\n12/24/2026,FEE,-0.29,\n12/23/2026,REFUND,,0.29',[-29,29]);
for(const [amount,type] of [['+0.29','Debit'],['-0.29','Credit'],['0.29 CR','Debit'],['(0.29)','Credit']]){const r=parse(typed([`12/24/2026,X,${amount},${type}`]));assert.deepEqual(r.filas,[]);assert.match(r.malas[0].motivo,/contradice/);}
const mixed=parse(typed(['12/24/2026,FEE,0.29,Debit','12/23/2026,WAGES,-1.00,Debit']));assert.deepEqual(mixed.filas.map(t=>t.centavos),[-100]);assert.match(mixed.malas[0].motivo,/contradice/);
for(const type of ['Unknown','Credit Card Payment','']){const r=parse(typed([`12/24/2026,X,0.29,${type}`]));assert.equal(r.filas.length,0);assert.match(r.malas[0].motivo,/claridad/);}
const partial=parse(typed([fee,'12/23/2026,Y,0.01,Unknown']));assert.deepEqual(partial.filas.map(t=>t.centavos),[-29]);assert.equal(partial.malas.length,1);
const unsigned=parse('Date,Description,Amount\n12/24/2026,MONTHLY FEE,0.29');assert.equal(unsigned.sinSigno,true);assert.equal(unsigned.filas[0].centavos,29);
const override=parse('Date,Description,Amount\n12/24/2026,MONTHLY FEE,0.29',{alReves:true});assert.equal(override.filas[0].centavos,-29);
// Actual Pages ledger integration (synthetic in-memory stores only).
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size;}};};
globalThis.localStorage=storage();globalThis.sessionStorage=storage();const RealDate=Date,now=new RealDate(2026,11,24,12).getTime();globalThis.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}};
const {clientApi:api}=await import('../src/clientStore.js');const {clasificar,cambioDeSaldo}=await import('../src/banco/clasificar.js');
await api.resetToSeed();let state=await api.createAccount({name:'Cuenta QA',kind:'banco',openingBalance:100});const accountId=state.accounts.rows[0].id;
const [f]=clasificar({filas:one.filas,cuentaId:accountId,state,opciones:{has:Boolean}});assert.equal(f.sugerida,'nuevo:variable:');assert.equal(cambioDeSaldo([{fila:f,accion:f.sugerida}],{cuentaId:accountId,today:state.today}),-29);
state=await api.importBank({accountId,rows:[{...f,accion:'nuevo:variable:Cuota QA'}]});assert.equal(Math.round(state.accounts.rows[0].balanceToday*100),9971);assert.equal(api.exportModel().accounts[0].openingBalance,100);assert.equal(api.exportModel().txns[0].section,'variable');assert.equal(api.exportModel().txns[0].amount,0.29);
const again=clasificar({filas:two.filas,cuentaId:accountId,state,opciones:{has:Boolean}});assert.equal(again[0].grupo,'fuera','full export after single row does not duplicate fee');assert.equal(again[1].centavos,100);
console.log('PASS bank single-row signs: 21 parser fixtures, exact −29¢ fee, stable reference, signed contradictions/ambiguity held out, localized decimals, actual Pages balance 9971¢ from 10000¢, full-export replay no duplicate.');
