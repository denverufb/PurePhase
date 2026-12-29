// Single-origin private operations console. No public checkout or label purchases.
import {html, client, css} from './ui.mjs'
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https://www.purephase.shop; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}
const reply=(value,status=200)=>Response.json(value,{status,headers})
const price=1499
function requireValue(ok,message='Check the fields and try again.',code=400){
 if(!ok)throw Object.assign(new Error(message),{safe:true,code})
}
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max
function address(a){
 const out={country:'US',name:'PurePhase'}
 for(const k of ['street1','city','state','zip']){
  requireValue(typeof a?.[k]==='string' && a[k].trim() && a[k].length<=100,'Complete the US address.')
  out[k]=a[k].trim()
 }
 out.state=out.state.toUpperCase()
 requireValue(/^[A-Z]{2}$/.test(out.state)&&/^\d{5}(-\d{4})?$/.test(out.zip),'Use a two-letter state and US ZIP code.')
 return out
}
export async function rates(env,from,to,parcel,send=fetch){
 requireValue(env.SHIPPO_TOKEN?.startsWith('shippo_test_'),'Add a Shippo test key in Worker secrets.',503)
 requireValue(from && parcel,'Save the sender and a measured box for this quantity first.',409)
 const {length,width,height,weight}=parcel
 const payload={address_from:address(from),address_to:address(to),async:false,
  parcels:[{length:String(length),width:String(width),height:String(height),weight:String(weight),distance_unit:'in',mass_unit:'oz'}]}
 let data
 try{
  const response=await send('https://api.goshippo.com/shipments/',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'ShippoToken '+env.SHIPPO_TOKEN,'Content-Type':'application/json'},
   body:JSON.stringify(payload)})
  if(response.ok)data=await response.json()
 }catch{}
 requireValue(Array.isArray(data?.rates),'Shippo did not return a quote. Check your test key and addresses.',502)
 const list=data.rates.filter(r=>r.currency==='USD'&&r.object_id&&/^\d+(\.\d{1,2})?$/.test(String(r.amount))&&Number(r.amount)>0)
 .map(r=>({provider:r.provider,service:r.servicelevel?.name,shipping:Math.round(Number(r.amount)*100),days:r.estimated_days??null}))
 .sort((a,b)=>a.shipping-b.shipping)
 requireValue(list.length,'No eligible USD rates. Check the package and destination.',422)
 return list
}
async function authorized(req,env){
 const key=env.ADMIN_TOKEN
 if(!key||key.length<32)return false
 const hash=s=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))
 const [a,b]=await Promise.all([hash('Bearer '+key),hash(req.headers.get('Authorization')||'')])
 if(crypto.subtle.timingSafeEqual)return crypto.subtle.timingSafeEqual(a,b)
 const x=new Uint8Array(a),y=new Uint8Array(b)
 let diff=0
 for(let i=0;i<32;i++)diff|=x[i]^y[i]
 return diff===0
}
export default {async fetch(req,env){
 try{
 const {pathname:path,origin}=new URL(req.url)
 const assets=new Map([['/',[html,'text/html']],['/admin.js',[client,'text/javascript']],['/admin.css',[css,'text/css']]])
 if(req.method==='GET'&&assets.has(path)){
  const [body,type]=assets.get(path)
  return new Response(body,{headers:{...headers,'Content-Type':type+'; charset=utf-8'}})
 }
 if(!path.startsWith('/api/'))return reply({error:'Not found'},404)
 requireValue(await authorized(req,env),'Sign in with the configured admin key.',401)
 requireValue(env.DB,'Database binding missing.',503)
 const sql=(query,...params)=>params.length?env.DB.prepare(query).bind(...params):env.DB.prepare(query)
 if(req.method==='GET'&&path==='/api/dashboard'){
  const product=await sql('SELECT * FROM product').first()
  const sender=await sql('SELECT address FROM origin').first()
  const parcels=(await sql('SELECT * FROM parcels ORDER BY qty').all()).results
  const orders=(await sql('SELECT id,created,qty,email,amount,shipping,status,tracking,test FROM orders ORDER BY created DESC LIMIT 100').all()).results
  const stats=await sql("SELECT count(*) AS orders,coalesce(sum(CASE WHEN status NOT IN ('cancelled','refunded') THEN qty ELSE 0 END),0) AS committed,coalesce(sum(CASE WHEN status IN ('paid','packed','shipped') THEN amount ELSE 0 END),0) AS sales FROM orders WHERE test=0").first()
  return reply({product,sender:sender?JSON.parse(sender.address):null,parcels,orders,stats,price,shippo:!!env.SHIPPO_TOKEN?.startsWith('shippo_test_')})
 }
 requireValue(req.method==='POST' && req.headers.get('Origin')===origin && req.headers.get('Content-Type')==='application/json','Invalid request.',403)
 const raw=await req.text()
 requireValue(raw.length<=4096,'Request too large.',413)
 let b
 try{b=JSON.parse(raw)}catch{}
 requireValue(b&&typeof b==='object')
 if(path==='/api/product'){
  requireValue(integer(b.capacity,0,100000)&&integer(b.version,0,1e9)&&(b.cost===null||integer(b.cost,0,1e6)))
  const result=await sql('UPDATE product SET capacity=?,unit_cost=?,version=version+1 WHERE id=1 AND version=?',b.capacity,b.cost,b.version).run()
  requireValue(result.meta.changes===1,'Settings changed. Refresh before saving.',409)
 }else if(path==='/api/sender'){
  await sql('INSERT OR REPLACE INTO origin(id,address) VALUES (1,?)',JSON.stringify(address(b))).run()
 }else if(path==='/api/box'){
  const measures=[b.length,b.width,b.height,b.weight]
  requireValue(integer(b.qty,1,12)&&measures.every((n,i)=>Number.isFinite(n)&&n>0&&n<=(i===3?2400:108)),'Use positive measurements, inches and ounces.')
  await sql('INSERT OR REPLACE INTO parcels VALUES (?,?,?,?,?)',b.qty,...measures).run()
 }else if(path==='/api/quote'){
  requireValue(integer(b.qty,1,12))
  const sender=await sql('SELECT address FROM origin').first()
  const parcel=await sql('SELECT * FROM parcels WHERE qty=?',b.qty).first()
  const options=await rates(env,sender&&JSON.parse(sender.address),b,parcel)
  return reply({options,subtotal:price*b.qty})
 }else if(path==='/api/sample'){
  await sql("INSERT INTO orders(id,qty,email,amount,shipping,status,test,ship_to) VALUES (?,1,'demo@example.com',?,0,'reserved',1,'{}')",'DEMO-'+crypto.randomUUID(),price).run()
 }else if(path==='/api/advance'){
  const next={reserved:'paid',paid:'packed',packed:'shipped'}[b.status]
  requireValue(typeof next==='string'&&typeof b.id==='string')
  const r=await sql('UPDATE orders SET status=? WHERE id=? AND test=1 AND status=?',next,b.id,b.status).run()
  requireValue(r.meta.changes===1,'Only current sample orders can be advanced.',409)
 }else if(path==='/api/clear-samples'){
  await sql('DELETE FROM orders WHERE test=1').run()
 }else return reply({error:'Not found'},404)
 return reply({ok:true})
 }catch(e){return e.safe?reply({error:e.message},e.code):reply({error:'Operation unavailable. Check database setup and inventory limits.'},503)}
}}
