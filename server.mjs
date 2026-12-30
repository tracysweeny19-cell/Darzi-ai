import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes,scryptSync,timingSafeEqual,randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const data=process.env.DATA_DIR||path.join(root,'data');
fs.mkdirSync(data,{recursive:true});
const db=new DatabaseSync(path.join(data,'darzi.sqlite'));
db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL,shop TEXT NOT NULL,active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,owner INTEGER NOT NULL REFERENCES users(id),customer TEXT NOT NULL,phone TEXT NOT NULL,garment TEXT NOT NULL,measurements TEXT NOT NULL,fee REAL NOT NULL,advance REAL NOT NULL,delivery TEXT,status TEXT NOT NULL,notes TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS customer_links(customer_id INTEGER PRIMARY KEY REFERENCES users(id),owner INTEGER NOT NULL REFERENCES users(id),name TEXT NOT NULL,phone TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS order_links(order_id INTEGER PRIMARY KEY REFERENCES orders(id),customer_id INTEGER NOT NULL REFERENCES users(id));
CREATE TABLE IF NOT EXISTS plans(id INTEGER PRIMARY KEY,name TEXT NOT NULL UNIQUE,monthly_paisa INTEGER NOT NULL,minute_paisa INTEGER NOT NULL,token_paisa_per_1000 INTEGER NOT NULL,active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS subscriptions(owner INTEGER PRIMARY KEY REFERENCES users(id),plan_id INTEGER NOT NULL REFERENCES plans(id),state TEXT NOT NULL DEFAULT 'active',start TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS usage(id TEXT PRIMARY KEY,owner INTEGER NOT NULL REFERENCES users(id),seconds INTEGER NOT NULL,tokens INTEGER NOT NULL,cost_paisa INTEGER NOT NULL,billed_paisa INTEGER NOT NULL,created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS invoices(id INTEGER PRIMARY KEY,owner INTEGER NOT NULL REFERENCES users(id),period TEXT NOT NULL,base_paisa INTEGER NOT NULL,usage_paisa INTEGER NOT NULL,status TEXT DEFAULT 'unpaid',created TEXT NOT NULL,UNIQUE(owner,period));
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,actor INTEGER,action TEXT NOT NULL,created TEXT NOT NULL);
INSERT OR IGNORE INTO plans(id,name,monthly_paisa,minute_paisa,token_paisa_per_1000) VALUES(1,'Basic',49900,100,100),(2,'Professional',99900,100,100);`);
function hash(p,s=randomBytes(16).toString('hex')){return s+':'+scryptSync(p,s,64).toString('hex')}
function check(p,h){const [s,k]=h.split(':');return timingSafeEqual(Buffer.from(k,'hex'),Buffer.from(hash(p,s).split(':')[1],'hex'))}
const adminEmail=(process.env.ADMIN_EMAIL||'').trim().toLowerCase();
if(!db.prepare("SELECT id FROM users WHERE role='admin'").get()){
  if(!adminEmail||!process.env.ADMIN_PASSWORD||process.env.ADMIN_PASSWORD.length<12)throw Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters) before first start.');
  db.prepare('INSERT INTO users(email,password,role,shop) VALUES(?,?,?,?)').run(adminEmail,hash(process.env.ADMIN_PASSWORD),'admin','Darzi AI');
}
const port=Number(process.env.PORT||3000), secure=process.env.COOKIE_SECURE!=='false';
const statuses=['Pending','Measurements Confirmed','Cutting','Stitching','Finishing','Ready','Delivered'];
const fields=['chest','shoulder','sleeve','length','waist','neck','hip','inseam','shalwar'];
const garments=['Shalwar Kameez','Shirt','Trousers','Waistcoat','Suit','Sherwani','Kurti','Frock','Abaya','Blouse','Other'];
const clean=(x,n=200)=>String(x??'').trim().slice(0,n);
function send(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value))}
function fail(status,message){throw Object.assign(Error(message),{status})}
async function body(req,limit=12e6){let n=0,parts=[];for await(const c of req){n+=c.length;if(n>limit)fail(413,'Request too large');parts.push(c)}try{return JSON.parse(Buffer.concat(parts).toString()||'{}')}catch{fail(400,'Invalid JSON')}}
function auth(req){const token=(req.headers.cookie||'').match(/(?:^|; )darzi_session=([a-f0-9]+)/)?.[1];return token&&db.prepare('SELECT u.id,u.email,u.role,u.shop,u.active,s.token FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1').get(token,Date.now())}
const pub=u=>({id:u.id,email:u.email,role:u.role,shop:u.shop});
const loginAttempts=new Map();
const month=()=>new Date().toISOString().slice(0,7);
const stamp=()=>new Date().toISOString();
const audit=(actor,action)=>db.prepare('INSERT INTO audit(actor,action,created) VALUES(?,?,?)').run(actor,action,stamp());
const planFor=owner=>db.prepare('SELECT p.*,s.state,s.start FROM plans p JOIN subscriptions s ON p.id=s.plan_id WHERE s.owner=?').get(owner);
function bill(owner,period=month()){const plan=planFor(owner);const sums=db.prepare('SELECT coalesce(sum(seconds),0) seconds,coalesce(sum(tokens),0) tokens,coalesce(sum(cost_paisa),0) cost_paisa,coalesce(sum(billed_paisa),0) billed_paisa FROM usage WHERE owner=? AND substr(created,1,7)=?').get(owner,period);return {period,plan:plan||null,...sums,base_paisa:plan?.monthly_paisa||0,total_paisa:(plan?.monthly_paisa||0)+sums.billed_paisa}}
function linkOrder(id,owner,cid){if(!cid){db.prepare('DELETE FROM order_links WHERE order_id=?').run(id);return}db.prepare('INSERT INTO order_links(order_id,customer_id) VALUES(?,?) ON CONFLICT(order_id) DO UPDATE SET customer_id=excluded.customer_id').run(id,cid)}
function validCustomer(owner,cid){if(cid&&!db.prepare('SELECT customer_id FROM customer_links WHERE owner=? AND customer_id=?').get(owner,Number(cid)))fail(400,'Choose a customer from your shop')}
const getOrders=(owner)=>db.prepare('SELECT o.*,l.customer_id FROM orders o LEFT JOIN order_links l ON o.id=l.order_id WHERE o.owner=? ORDER BY o.id DESC').all(owner).map(decode);
function newUser(email,password,role,shop,active=1){if(!email.includes('@')||password.length<12||!shop)fail(400,'Valid email, name and password of 12+ characters required');if(db.prepare('SELECT id FROM users WHERE email=?').get(email))fail(409,'Email already registered');return Number(db.prepare('INSERT INTO users(email,password,role,shop,active) VALUES(?,?,?,?,?)').run(email,hash(password),role,shop,active).lastInsertRowid)}

function orderInput(b){const customer=clean(b.customer,120),phone=clean(b.phone,40),garment=clean(b.garment),fee=Number(b.fee),advance=Number(b.advance||0),status=b.status||'Pending';
 if(!customer||!phone||!garments.includes(garment)||!statuses.includes(status)||!Number.isFinite(fee)||!Number.isFinite(advance)||fee<0||advance<0||advance>fee)fail(400,'Check customer, phone, garment and charges.');
 const m={};for(const k of fields){const v=b.measurements?.[k];if(v!==''&&v!=null){if(!Number.isFinite(Number(v))||Number(v)<=0||Number(v)>200)fail(400,'Invalid measurement: '+k);m[k]=Number(v)}}
 const delivery=clean(b.delivery,10);if(delivery&&!/^\d{4}-\d{2}-\d{2}$/.test(delivery))fail(400,'Invalid delivery date');
 return [customer,phone,garment,JSON.stringify(m),fee,advance,delivery,status,clean(b.notes,2000)]
}
const decode=o=>({...o,measurements:JSON.parse(o.measurements)});
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
 try{
 const url=new URL(req.url,'http://localhost'),p=url.pathname,m=req.method;
 if(p.startsWith('/api/')){
  if(m!=='GET'&&req.headers.origin){const o=new URL(req.headers.origin);if(o.host!==req.headers.host)fail(403,'Invalid origin')}
  if(p==='/api/public/plans'&&m==='GET')return send(res,200,db.prepare('SELECT id,name,monthly_paisa,minute_paisa,token_paisa_per_1000 FROM plans WHERE active=1').all());
  if(p==='/api/register'&&m==='POST'){if(process.env.ALLOW_REGISTRATION!=='true')fail(403,'Registration is currently invitation-only');const b=await body(req,5000);const id=newUser(clean(b.email).toLowerCase(),clean(b.password,300),'tailor',clean(b.shop,120),0);db.prepare("INSERT INTO subscriptions VALUES(?,1,'pending',?)").run(id,stamp());audit(id,'Shop registration awaiting approval');return send(res,201,{ok:true})}
  if(p==='/api/login'&&m==='POST'){
   const key=req.socket.remoteAddress;let a=loginAttempts.get(key)||{count:0,time:Date.now()};if(Date.now()-a.time>900000)a={count:0,time:Date.now()};if(a.count>=15)fail(429,'Try again later');a.count++;loginAttempts.set(key,a);
   const b=await body(req,5000),u=db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(clean(b.email).toLowerCase());if(!u||!check(clean(b.password,300),u.password))fail(401,'Incorrect email or password');
   loginAttempts.delete(key);const token=randomBytes(32).toString('hex');db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(token,u.id,Date.now()+86400000*7);
   res.setHeader('Set-Cookie','darzi_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800'+(secure?'; Secure':''));return send(res,200,pub(u));
  }
  const u=auth(req);if(!u)fail(401,'Sign in first');
  if(p==='/api/me'&&m==='GET')return send(res,200,{...pub(u),aiConfigured:!!process.env.AI_ENDPOINT});
  if(p==='/api/logout'&&m==='POST'){db.prepare('DELETE FROM sessions WHERE token=?').run(u.token);res.setHeader('Set-Cookie','darzi_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict'+(secure?'; Secure':''));return send(res,200,{ok:true})}
  if(p==='/api/shops'&&u.role==='admin'){
   if(m==='GET')return send(res,200,db.prepare("SELECT u.id,u.email,u.shop,u.active,count(o.id) orders FROM users u LEFT JOIN orders o ON o.owner=u.id WHERE u.role='tailor' GROUP BY u.id ORDER BY u.id DESC").all());
   if(m==='POST'){const b=await body(req,5000),email=clean(b.email).toLowerCase(),shop=clean(b.shop,120),password=clean(b.password,300);if(!email.includes('@')||!shop||password.length<12)fail(400,'Enter valid email, shop and 12+ character password');if(db.prepare('SELECT id FROM users WHERE email=?').get(email))fail(409,'Email already registered');const id=newUser(email,password,'tailor',shop);db.prepare("INSERT INTO subscriptions VALUES(?,1,'active',?)").run(id,stamp());audit(u.id,'Created shop '+id);return send(res,201,{ok:true})}
  }
  if(/^\/api\/shops\/\d+$/.test(p)&&m==='PATCH'&&u.role==='admin'){const b=await body(req,5000),id=Number(p.split('/').pop());db.prepare("UPDATE users SET active=? WHERE id=? AND role='tailor'").run(b.active?1:0,id);db.prepare('UPDATE subscriptions SET state=? WHERE owner=?').run(b.active?'active':'suspended',id);if(!b.active)db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);audit(u.id,'Changed shop status '+id);return send(res,200,{ok:true})}
  if(u.role!=='admin'&&(p.startsWith('/api/admin/')||p==='/api/plans'||p==='/api/audit'||p.startsWith('/api/shops')))fail(403,'Administrator access required');
  if(u.role==='admin'){
   if(p==='/api/admin/overview'&&m==='GET')return send(res,200,{shops:db.prepare("SELECT count(*) total,coalesce(sum(active),0) active FROM users WHERE role='tailor'").get(),customers:db.prepare("SELECT count(*) n FROM users WHERE role='customer'").get().n,orders:db.prepare('SELECT count(*) n FROM orders').get().n,usage:db.prepare('SELECT coalesce(sum(seconds),0) seconds,coalesce(sum(tokens),0) tokens,coalesce(sum(cost_paisa),0) cost_paisa,coalesce(sum(billed_paisa),0) billed_paisa FROM usage WHERE substr(created,1,7)=?').get(month()),paid:db.prepare("SELECT coalesce(sum(base_paisa+usage_paisa),0) n FROM invoices WHERE status='paid'").get().n,aiConfigured:!!process.env.AI_ENDPOINT});
   if(p==='/api/plans'&&m==='GET')return send(res,200,db.prepare('SELECT * FROM plans').all());
   if(p==='/api/plans'&&m==='POST'){const b=await body(req,5000);const name=clean(b.name,60),values=[b.monthly_paisa,b.minute_paisa,b.token_paisa_per_1000].map(Number);if(!name||values.some(x=>!Number.isSafeInteger(x)||x<0))fail(400,'Enter non-negative whole paisa prices');db.prepare('INSERT INTO plans(name,monthly_paisa,minute_paisa,token_paisa_per_1000) VALUES(?,?,?,?)').run(name,...values);audit(u.id,'Created plan '+name);return send(res,201,{ok:true})}
   if(p==='/api/admin/subscription'&&m==='POST'){const b=await body(req,5000);const owner=Number(b.owner),plan=Number(b.plan);if(!db.prepare("SELECT id FROM users WHERE id=? AND role='tailor'").get(owner)||!db.prepare('SELECT id FROM plans WHERE id=? AND active=1').get(plan))fail(400,'Invalid shop or plan');db.prepare("INSERT INTO subscriptions VALUES(?,?,'active',?) ON CONFLICT(owner) DO UPDATE SET plan_id=excluded.plan_id").run(owner,plan,stamp());audit(u.id,'Changed shop plan '+owner);return send(res,200,{ok:true})}
   if(p==='/api/admin/invoices'&&m==='GET')return send(res,200,db.prepare('SELECT i.*,u.shop FROM invoices i JOIN users u ON u.id=i.owner ORDER BY i.id DESC').all());
   if(p==='/api/admin/invoices'&&m==='POST'){const b=await body(req,5000),period=clean(b.period,7);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)||period>=month())fail(400,'Only closed monthly periods can be finalized');let created=0;for(const s of db.prepare("SELECT owner,start FROM subscriptions WHERE substr(start,1,7)<=? AND state='active'").all(period)){const a=bill(s.owner,period);created+=Number(db.prepare("INSERT OR IGNORE INTO invoices(owner,period,base_paisa,usage_paisa,created) VALUES(?,?,?,?,?)").run(s.owner,period,a.base_paisa,a.billed_paisa,stamp()).changes)}audit(u.id,'Finalized invoice batch '+period);return send(res,200,{created})}
   if(/^\/api\/admin\/invoices\/\d+$/.test(p)&&m==='PATCH'){const b=await body(req,5000);if(b.status!=='paid')fail(400,'Only record confirmed payments');const id=Number(p.split('/').pop());db.prepare("UPDATE invoices SET status='paid' WHERE id=?").run(id);audit(u.id,'Recorded manual invoice payment '+id);return send(res,200,{ok:true})}
   if(p==='/api/audit'&&m==='GET')return send(res,200,db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 100').all());
   fail(404,'Admin route not found');
  }
  if(u.role==='customer'){
   if(p==='/api/customer/orders'&&m==='GET')return send(res,200,db.prepare('SELECT o.*,s.shop FROM orders o JOIN order_links l ON l.order_id=o.id JOIN users s ON s.id=o.owner WHERE l.customer_id=? ORDER BY o.id DESC').all(u.id).map(decode));
   fail(403,'Customer access only');
  }
  if(u.role!=='tailor')fail(403,'Tailor account required');
  if(p==='/api/customers'&&m==='GET')return send(res,200,db.prepare('SELECT l.customer_id id,l.name,l.phone,u.email FROM customer_links l JOIN users u ON u.id=l.customer_id WHERE l.owner=? ORDER BY l.name').all(u.id));
  if(p==='/api/customers'&&m==='POST'){const b=await body(req,5000),name=clean(b.name,120),phone=clean(b.phone,40);if(!name||!phone)fail(400,'Name and phone required');const id=newUser(clean(b.email).toLowerCase(),clean(b.password,300),'customer',name);db.prepare('INSERT INTO customer_links VALUES(?,?,?,?)').run(id,u.id,name,phone);audit(u.id,'Created customer '+id);return send(res,201,{id})}
  if(p==='/api/billing'&&m==='GET')return send(res,200,{...bill(u.id),history:db.prepare('SELECT * FROM invoices WHERE owner=? ORDER BY period DESC').all(u.id)});

  if(p==='/api/orders'&&m==='GET')return send(res,200,getOrders(u.id));
  if(p==='/api/orders'&&m==='POST'){const b=await body(req,20000),v=orderInput(b);validCustomer(u.id,b.customer_id);const r=db.prepare('INSERT INTO orders(owner,customer,phone,garment,measurements,fee,advance,delivery,status,notes) VALUES(?,?,?,?,?,?,?,?,?,?)').run(u.id,...v);const id=Number(r.lastInsertRowid);linkOrder(id,u.id,b.customer_id);audit(u.id,'Created order '+id);return send(res,201,{id})}
  if(/^\/api\/orders\/\d+$/.test(p)&&m==='PUT'){const id=Number(p.split('/').pop()),b=await body(req,20000);validCustomer(u.id,b.customer_id);const r=db.prepare('UPDATE orders SET customer=?,phone=?,garment=?,measurements=?,fee=?,advance=?,delivery=?,status=?,notes=? WHERE id=? AND owner=?').run(...orderInput(b),id,u.id);if(!r.changes)fail(404,'Order not found');linkOrder(id,u.id,b.customer_id);audit(u.id,'Updated order '+id);return send(res,200,{id})}
  if(p==='/api/ai/extract'&&m==='POST'){
   if(!process.env.AI_ENDPOINT)fail(503,'AI API is not yet configured. Enter measurements manually.');
   const plan=planFor(u.id);if(!plan||plan.state!=='active')fail(403,'Active subscription required');
   const b=await body(req);if(!b.consent)fail(400,'Recording consent required');if(!b.audio&&!b.transcript)fail(400,'Record audio or provide a transcript');
   const requestId=clean(b.requestId,100)||randomUUID();if(!/^[A-Za-z0-9_-]{10,100}$/.test(requestId))fail(400,'Invalid request ID');
   const existing=db.prepare('SELECT id FROM usage WHERE id=?').get(requestId);if(existing)fail(409,'Request already billed; do not resubmit');
   const response=await fetch(process.env.AI_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':requestId,...(process.env.AI_KEY?{Authorization:'Bearer '+process.env.AI_KEY}:{})},body:JSON.stringify({audio:b.audio,mime:b.mime,transcript:clean(b.transcript,10000),schema:{customer:'string',phone:'string',garment:garments,measurements:fields,fee:'number',advance:'number',delivery:'YYYY-MM-DD',notes:'string'}}),signal:AbortSignal.timeout(60000)});
   if(!response.ok)fail(502,'AI provider returned an error');const result=await response.json();const counters=[result.usage?.seconds,result.usage?.tokens,result.usage?.cost_paisa].map(Number);
   if(counters.some(x=>!Number.isSafeInteger(x)||x<0)||!result.draft||typeof result.draft!=='object')fail(502,'Adapter must return draft and verified usage counters');
   const [seconds,tokens,cost]=counters,billed=Math.ceil(seconds*plan.minute_paisa/60+tokens*plan.token_paisa_per_1000/1000);
   db.prepare('INSERT OR IGNORE INTO usage VALUES(?,?,?,?,?,?,?)').run(requestId,u.id,seconds,tokens,cost,billed,stamp());audit(u.id,'AI extraction '+requestId);
   return send(res,200,{draft:result.draft,transcript:result.transcript||'',billed_paisa:billed})
  }
  fail(404,'Not found');
 }
 if(m!=='GET')fail(405,'Method not allowed');
 const files={'/':'index.html','/app.js':'app.js','/style.css':'style.css','/manifest.json':'manifest.json','/icon.svg':'icon.svg','/sw.js':'sw.js'};
 const file=files[p];if(!file)fail(404,'Not found');const type={html:'text/html; charset=utf-8',js:'application/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml'}[file.split('.').pop()];res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache'});res.end(fs.readFileSync(path.join(root,'public',file)));
 }catch(e){if(!e.status)console.error(e.message);send(res,e.status||500,{error:e.status?e.message:'Server error'});}
});
server.listen(port,'0.0.0.0',()=>console.log('Darzi AI listening on '+port));
