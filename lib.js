const fs=require("fs"),path=require("path");

const ACT={cw:"CW",pe:"PE",bq:"BQ",it:"IT",rb:"RB"};
const NO_RE=/^(CW|PE|BQ|IT|RB)-\d{6}-[A-Z0-9]{4,8}$/;
const CID_RE=/^[A-Za-z0-9-]{8,64}$/;
const AL="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const rnd=n=>{let s="";for(let i=0;i<n;i++)s+=AL[Math.floor(Math.random()*AL.length)];return s};

/* Crée les tables (et met à jour une ancienne base sans rien perdre). */
function initDb(db){
  db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,username TEXT UNIQUE NOT NULL,name TEXT NOT NULL,hash TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'user',status TEXT NOT NULL DEFAULT 'active',created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS invoices(id INTEGER PRIMARY KEY,no TEXT UNIQUE NOT NULL,act TEXT NOT NULL,cur TEXT NOT NULL,client TEXT NOT NULL,lines TEXT NOT NULL,total REAL NOT NULL,uid INTEGER NOT NULL,author TEXT NOT NULL,at INTEGER NOT NULL);`);
  const cols=db.prepare("PRAGMA table_info(invoices)").all().map(c=>c.name);
  if(!cols.includes("cid"))db.exec("ALTER TABLE invoices ADD COLUMN cid TEXT");
  if(!cols.includes("received"))db.exec("ALTER TABLE invoices ADD COLUMN received INTEGER");
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS inv_cid ON invoices(uid,cid);
CREATE TRIGGER IF NOT EXISTS inv_no_update BEFORE UPDATE ON invoices BEGIN SELECT RAISE(ABORT,'Facture verrouillée'); END;
CREATE TRIGGER IF NOT EXISTS inv_no_delete BEFORE DELETE ON invoices BEGIN SELECT RAISE(ABORT,'Facture verrouillée'); END;`);
}

/* Enregistre une facture. Renvoie {code,row} ou {code,error}.
   "cid" = identifiant unique créé sur le téléphone : si le même envoi arrive deux fois
   (coupure réseau), la facture n'est enregistrée qu'une seule fois. */
function makeCreateInvoice(db){
  const byCid=db.prepare("SELECT * FROM invoices WHERE uid=? AND cid=?");
  const byId=db.prepare("SELECT * FROM invoices WHERE id=?");
  const ins=db.prepare("INSERT INTO invoices(no,act,cur,client,lines,total,uid,author,at,cid,received) VALUES(?,?,?,?,?,?,?,?,?,?,?)");
  return function create(user,body){
    body=body||{};
    const {act,cur,client,lines}=body;
    if(!ACT[act])return{code:400,error:"Activité invalide"};
    if(!["CDF","USD"].includes(cur))return{code:400,error:"Devise invalide"};
    if(!String(client||"").trim()||String(client).length>100)return{code:400,error:"Client requis"};
    if(!Array.isArray(lines)||!lines.length||lines.length>100)return{code:400,error:"Lignes invalides"};
    const L=[];
    for(const l of lines){
      const d=String(l&&l.d||"").trim(),n=Number(l&&l.q),u=Number(l&&l.u);
      if(!d||d.length>200||!(n>0)||!(u>=0)||!isFinite(n)||!isFinite(u))return{code:400,error:"Ligne invalide"};
      L.push({d,q:n,u});
    }
    const total=Math.round(L.reduce((a,l)=>a+l.q*l.u,0)*100)/100;
    if(total<=0)return{code:400,error:"Le total doit être supérieur à zéro"};
    let cid=null;
    if(body.cid!==undefined&&body.cid!==null){cid=String(body.cid);if(!CID_RE.test(cid))return{code:400,error:"Identifiant d'envoi invalide"}}
    if(cid){const ex=byCid.get(user.id,cid);if(ex)return{code:200,row:ex,dup:true}}
    const now=Date.now();
    let at=Number(body.at);
    if(!Number.isFinite(at)||at>now+3e5||at<now-45*864e5)at=now;   // date du téléphone, si plausible
    const ymd=new Date(at).toISOString().slice(2,10).replace(/-/g,"");
    let no=String(body.no||"");
    if(!NO_RE.test(no)||no.slice(0,2)!==ACT[act]||no.slice(3,9)!==ymd)no=ACT[act]+"-"+ymd+"-"+rnd(5);
    for(let t=0;t<6;t++){
      try{
        const r=ins.run(no,act,cur,String(client).trim(),JSON.stringify(L),total,user.id,user.name,at,cid,now);
        return{code:201,row:byId.get(Number(r.lastInsertRowid))};
      }catch(e){
        const m=String(e&&e.message);
        if(/invoices\.no\b/.test(m)){no=ACT[act]+"-"+ymd+"-"+rnd(t>2?6:5);continue}
        if(/invoices\.cid\b/.test(m)){const ex=cid&&byCid.get(user.id,cid);if(ex)return{code:200,row:ex,dup:true}}
        throw e;
      }
    }
    return{code:500,error:"Impossible de générer un numéro de facture unique"};
  };
}

/* Copie de sauvegarde de la base (une par jour, on garde les 14 dernières). */
function backup(db,dir,keep=14){
  fs.mkdirSync(dir,{recursive:true});
  const f=path.join(dir,"pk-"+new Date().toISOString().slice(0,10)+".db");
  if(!fs.existsSync(f))db.exec("VACUUM INTO '"+f.replace(/'/g,"''")+"'");
  const all=fs.readdirSync(dir).filter(x=>/^pk-\d{4}-\d{2}-\d{2}\.db$/.test(x)).sort();
  all.slice(0,Math.max(0,all.length-keep)).forEach(x=>fs.unlinkSync(path.join(dir,x)));
  return f;
}

module.exports={ACT,initDb,makeCreateInvoice,backup};
