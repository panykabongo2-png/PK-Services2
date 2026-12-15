const express=require("express"),{DatabaseSync}=require("node:sqlite"),bcrypt=require("bcryptjs"),jwt=require("jsonwebtoken"),cp=require("cookie-parser"),fs=require("fs"),path=require("path"),{ACT,initDb,makeCreateInvoice,backup}=require("./lib");
try{fs.readFileSync(path.join(__dirname,".env"),"utf8").split(/\r?\n/).forEach(l=>{const m=l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2]})}catch{}
const {PORT=3000,ADMIN_USER="admin",ADMIN_PASSWORD,JWT_SECRET,DB_FILE=path.join(__dirname,"data","pk.db")}=process.env;
if(!ADMIN_PASSWORD||!JWT_SECRET){console.error("Définissez ADMIN_PASSWORD et JWT_SECRET dans le fichier .env");process.exit(1)}
fs.mkdirSync(path.dirname(DB_FILE),{recursive:true});
const db=new DatabaseSync(DB_FILE);db.exec("PRAGMA journal_mode=WAL");
initDb(db);
const createInvoice=makeCreateInvoice(db);
if(!db.prepare("SELECT 1 FROM users WHERE role='admin'").get())
  db.prepare("INSERT INTO users(username,name,hash,role,created) VALUES(?,?,?,?,?)").run(ADMIN_USER.toLowerCase(),"Administrateur",bcrypt.hashSync(ADMIN_PASSWORD,10),"admin",Date.now());
const app=express();if(process.env.TRUST_PROXY)app.set("trust proxy",1);
app.use(express.json({limit:"100kb"}),cp());
const err=(s,c,m)=>s.status(c).json({error:m});
function auth(q,s,n){try{const {id}=jwt.verify(q.cookies.t,JWT_SECRET);const u=db.prepare("SELECT * FROM users WHERE id=?").get(id);if(!u||u.status!=="active")throw 0;q.u=u;n()}catch{err(s,401,"Non connecté")}}
const adm=(q,s,n)=>q.u.role==="admin"?n():err(s,403,"Réservé à l'administrateur");
const fails=new Map();
app.post("/api/login",(q,s)=>{
  const f=fails.get(q.ip)||{n:0,t:Date.now()};if(Date.now()-f.t>9e5){f.n=0;f.t=Date.now()}
  if(f.n>=8)return err(s,429,"Trop de tentatives, réessayez dans 15 minutes");
  const u=db.prepare("SELECT * FROM users WHERE username=?").get(String(q.body.username||"").trim().toLowerCase());
  if(!u||u.status!=="active"||!bcrypt.compareSync(String(q.body.password||""),u.hash)){f.n++;fails.set(q.ip,f);return err(s,401,"Identifiant ou mot de passe incorrect, ou compte désactivé")}
  fails.delete(q.ip);
  s.cookie("t",jwt.sign({id:u.id},JWT_SECRET,{expiresIn:"14d"}),{httpOnly:true,sameSite:"strict",secure:process.env.COOKIE_SECURE==="true",maxAge:14*864e5});s.json({ok:1});
});
app.get("/api/ping",(q,s)=>s.json({ok:1}));
app.post("/api/logout",(q,s)=>{s.clearCookie("t");s.json({ok:1})});
app.get("/api/me",auth,(q,s)=>s.json({user:{id:q.u.id,name:q.u.name,role:q.u.role}}));
app.get("/api/users",auth,adm,(q,s)=>s.json(db.prepare("SELECT id,username,name,status,created FROM users ORDER BY id").all()));
app.post("/api/users",auth,adm,(q,s)=>{
  const username=String(q.body.username||"").trim().toLowerCase(),name=String(q.body.name||"").trim(),pw=String(q.body.password||"");
  if(!/^[a-z0-9._-]{3,30}$/.test(username))return err(s,400,"Identifiant : 3 à 30 caractères (lettres, chiffres, . _ -)");
  if(!name||name.length>60)return err(s,400,"Nom requis");
  if(pw.length<6)return err(s,400,"Mot de passe : 6 caractères minimum");
  try{db.prepare("INSERT INTO users(username,name,hash,created) VALUES(?,?,?,?)").run(username,name,bcrypt.hashSync(pw,10),Date.now());s.json({ok:1})}
  catch{err(s,409,"Cet identifiant existe déjà")}
});
app.patch("/api/users/:id",auth,adm,(q,s)=>{
  const u=db.prepare("SELECT * FROM users WHERE id=?").get(+q.params.id);
  if(!u||u.role==="admin")return err(s,404,"Utilisateur introuvable");
  if(q.body.status){if(!["active","blocked"].includes(q.body.status))return err(s,400,"Statut invalide");db.prepare("UPDATE users SET status=? WHERE id=?").run(q.body.status,u.id)}
  if(q.body.password){if(String(q.body.password).length<6)return err(s,400,"Mot de passe : 6 caractères minimum");db.prepare("UPDATE users SET hash=? WHERE id=?").run(bcrypt.hashSync(String(q.body.password),10),u.id)}
  s.json({ok:1});
});
const out=r=>({id:r.id,no:r.no,act:r.act,cur:r.cur,client:r.client,lines:JSON.parse(r.lines),total:r.total,uid:r.uid,by:r.author,at:r.at,cid:r.cid||null});
app.get("/api/invoices",auth,(q,s)=>{
  const rows=q.u.role==="admin"?db.prepare("SELECT * FROM invoices ORDER BY at DESC").all():db.prepare("SELECT * FROM invoices WHERE uid=? ORDER BY at DESC").all(q.u.id);
  s.json(rows.map(out));
});
app.post("/api/invoices",auth,(q,s)=>{
  let r;try{r=createInvoice(q.u,q.body)}catch(e){console.error(e);return err(s,500,"Erreur du serveur")}
  if(r.error)return err(s,r.code,r.error);
  s.status(r.code).json(out(r.row));
});
app.use("/vendor",express.static(path.join(__dirname,"node_modules","jspdf","dist")));
app.use(express.static(path.join(__dirname,"public"),{setHeaders:(res,f)=>{if(/(sw\.js|index\.html|manifest\.webmanifest)$/.test(f))res.setHeader("Cache-Control","no-cache")}}));
const BK=path.join(path.dirname(DB_FILE),"backups"),doBackup=()=>{try{backup(db,BK)}catch(e){console.error("Sauvegarde impossible :",e.message)}};
doBackup();setInterval(doBackup,6*36e5);
app.listen(PORT,()=>console.log("PK Services sur http://localhost:"+PORT));
