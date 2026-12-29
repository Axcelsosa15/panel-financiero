import { isIP } from "node:net";

// The SQLite API has no accounts or passwords. Require concrete authority
// before any body parsing, undo bookkeeping, or database mutation. Never trust
// X-Forwarded-Host/Origin. LAN and Codespaces remain intentional opt-ins.
const parseAuthority = raw => {
  if(typeof raw!=="string" || !/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::[0-9]{1,5})?$/i.test(raw))return null;
  try {
    const url=new URL("http://"+raw);
    if(url.username||url.password||url.pathname!=="/"||url.search||url.hash)return null;
    // No alternate numeric encodings (e.g. 2130706433) or normalization aliases.
    const originalHost=(raw.startsWith("[")?raw.slice(0,raw.indexOf("]")+1):raw.split(":")[0]).toLowerCase();
    if(originalHost!==url.hostname.toLowerCase())return null;
    return {name:url.hostname.toLowerCase(),authority:raw.toLowerCase()};
  }catch{return null;}
};
const privateIp = name => {
  const literal=name.replace(/^\[|\]$/g,"");
  if(isIP(literal)===4){
    const [a,b]=literal.split(".").map(Number);
    return a===10||a===192&&b===168||a===172&&b>=16&&b<=31||a===169&&b===254;
  }
  return isIP(literal)===6&&(/^(?:fc|fd|fe[89ab])/i.test(literal));
};
export function localApiGuard(env=process.env) {
  const host=env.PANEL_HOST||"127.0.0.1";
  const lan=host==="0.0.0.0"||host==="::"||privateIp(host);
  const configured=String(env.PANEL_ALLOWED_HOSTS||"").split(",").map(s=>s.trim().toLowerCase()).filter(Boolean);
  const codespace=env.CODESPACE_NAME, domain=env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN||"app.github.dev";
  const codeHosts=codespace?[5173,8787,Number(env.PORT||8787)].map(port=>`${codespace}-${port}.${domain}`.toLowerCase()):[];
  const allowed=authority=>authority&&(["localhost","127.0.0.1","[::1]"].includes(authority.name)
    ||codeHosts.includes(authority.name)||configured.includes(authority.name)
    ||(lan&&privateIp(authority.name))||host.toLowerCase()===authority.name);
  return (req,res,next)=>{
    if(!/^\/api(?:\/|$)/i.test(req.path))return next();
    const authority=parseAuthority(req.get("host"));
    const deny=()=>res.status(403).json({error:"Origen local no autorizado"});
    if(!allowed(authority))return deny();
    const site=req.get("sec-fetch-site");
    if(site&&site!=="same-origin"&&site!=="none")return deny();
    const origin=req.get("origin");
    if(origin){
      let url;
      try{url=new URL(origin);}catch{return deny();}
      const originAuthority=parseAuthority(url.host);
      if(!["http:","https:"].includes(url.protocol)||url.origin!==origin||!allowed(originAuthority)
        ||originAuthority.authority!==authority.authority)return deny();
    }
    next();
  };
}
