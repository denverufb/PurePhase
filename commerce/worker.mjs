// Single-origin private operations console. Sandbox and live checkout gated separately.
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
export async function rates(env,from,to,parcel,send=fetch,live=false){
 const token=live?env.SHIPPO_LIVE_TOKEN:env.SHIPPO_TOKEN
 requireValue(token?.startsWith(live?'shippo_live_':'shippo_test_'),'Add the matching Shippo key in Worker secrets.',503)
 requireValue(from && parcel,'Save the sender and a measured box for this quantity first.',409)
 const {length,width,height,weight}=parcel
 const payload={address_from:address(from),address_to:address(to),async:false,
  parcels:[{length:String(length),width:String(width),height:String(height),weight:String(weight),distance_unit:'in',mass_unit:'oz'}]}
 let data
 try{
  const response=await send('https://api.goshippo.com/shipments/',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'ShippoToken '+token,'Content-Type':'application/json'},
   body:JSON.stringify(payload)})
  if(response.ok)data=await response.json()
 }catch{}
 requireValue(Array.isArray(data?.rates),'Shippo did not return a quote. Check your test key and addresses.',502)
 const list=data.rates.filter(r=>r.provider&&r.servicelevel?.name&&r.currency==='USD'&&r.object_id&&/^\d+(\.\d{1,2})?$/.test(String(r.amount))&&Number(r.amount)>0)
 .map(r=>({provider:r.provider,service:r.servicelevel?.name,shipping:Math.round(Number(r.amount)*100),days:r.estimated_days??null}))
 .sort((a,b)=>a.shipping-b.shipping)
 requireValue(list.length,'No eligible USD rates. Check the package and destination.',422)
 return list
}
async function digest(value){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
}
async function throttle(req,sql,scope,limit){
 const bucket=scope+await digest(req.headers.get('CF-Connecting-IP')||'local')
 const period=Math.floor(Date.now()/600000)
 await sql('CREATE TABLE IF NOT EXISTS request_counts(bucket TEXT PRIMARY KEY,period INTEGER,n INTEGER)').run()
 const row=await sql('INSERT INTO request_counts VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET period=excluded.period,n=CASE WHEN period=excluded.period THEN n+1 ELSE 1 END RETURNING n',bucket,period).first()
 requireValue(row?.n<=limit,'Too many attempts. Try again in 10 minutes.',429)
 if(row.n===1)await sql('DELETE FROM request_counts WHERE period<?',period-1).run()
}
async function login(req,env,sql){
 await throttle(req,sql,'login',8)
 const input=await req.text()
 requireValue(input.length<=512,'Invalid password.',401)
 const password=JSON.parse(input)?.password
 requireValue(typeof password==='string'&&env.ADMIN_PASSWORD?.length>=10,'Invalid password.',401)
 const a=await digest(password),b=await digest(env.ADMIN_PASSWORD)
 let diff=0
 for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i)
 requireValue(!diff,'Invalid password.',401)
 await sql('CREATE TABLE IF NOT EXISTS admin_sessions(id TEXT PRIMARY KEY,expires INTEGER)').run()
 await sql('DELETE FROM admin_sessions WHERE expires<=?',Date.now()).run()
 const token=crypto.randomUUID()+crypto.randomUUID()
 await sql('INSERT INTO admin_sessions VALUES (?,?)',await digest(token),Date.now()+3600000).run()
 return sessionReply(token)
}
function sessionReply(token){
 return Response.json({ok:true},{headers:{...headers,'Set-Cookie':'__Host-pp='+token+'; Max-Age='+(token?3600:0)+'; Path=/; Secure; HttpOnly; SameSite=Strict'}})
}
export default {async fetch(req,env){
 try{
 const {pathname:path,origin}=new URL(req.url)
 const assets=new Map([['/',[html,'text/html']],['/admin.js',[client,'text/javascript']],['/admin.css',[css,'text/css']]])
 if(req.method==='GET'&&assets.has(path)){
  const [body,type]=assets.get(path)
  return new Response(body,{headers:{...headers,'Content-Type':type+'; charset=utf-8'}})
 }
 if(req.method==='GET'&&path==='/preorder')return Response.redirect(storeSite+'/checkout.html',302)
 const db=(q,...args)=>args.length?env.DB.prepare(q).bind(...args):env.DB.prepare(q)
 if(path==='/stripe/webhook'&&req.method==='POST')return await webhook(req,env,db)
 if(path.startsWith('/store/')&&req.headers.get('Origin')===storeSite){
  const cors={'Access-Control-Allow-Origin':storeSite,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin','Cache-Control':'no-store'}
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors})
  try{
   const response=await storefront(req,env,db,path,storeSite)
   for(const [k,v] of Object.entries(cors))response.headers.set(k,v)
   return response
  }catch(e){return Response.json({error:e.safe?e.message:'Checkout unavailable. Please try again.'},{status:e.safe?e.code:503,headers:cors})}
 }
 if(!path.startsWith('/api/'))return reply({error:'Not found'},404)

 requireValue(env.DB,'Database binding missing.',503)
 const sql=(query,...params)=>params.length?env.DB.prepare(query).bind(...params):env.DB.prepare(query)
 if(req.method==='POST')requireValue(req.headers.get('Origin')===origin&&req.headers.get('Content-Type')==='application/json','Invalid request.',403)
 if(req.method==='POST'&&path==='/api/login')return await login(req,env,sql)
 const sid=(req.headers.get('Cookie')||'').match(/(?:^|; *)__Host-pp=([a-f0-9-]{72})(?:;|$)/)?.[1]
 requireValue(sid,'Please sign in.',401)
 const hash=await digest(sid)
 if(req.method==='POST'&&path==='/api/logout'){
  await sql('DELETE FROM admin_sessions WHERE id=?',hash).run()
  return sessionReply('')
 }
 requireValue(await sql('SELECT id FROM admin_sessions WHERE id=? AND expires>?',hash,Date.now()).first(),'Session expired. Reload to sign in.',401)
 if(req.method==='GET'&&path==='/api/dashboard'){
  const product=await sql('SELECT * FROM product').first()
  const sender=await sql('SELECT address FROM origin').first()
  const parcels=(await sql('SELECT * FROM parcels ORDER BY qty').all()).results
  const orders=(await sql('SELECT id,created,qty,email,amount,shipping,status,tracking,test,ship_to FROM orders WHERE test=0 OR payment_ref IS NULL ORDER BY test ASC,created DESC LIMIT 300').all()).results
  const stats=await sql("SELECT count(*) AS orders,coalesce(sum(CASE WHEN status NOT IN ('cancelled','refunded') THEN qty ELSE 0 END),0) AS committed,coalesce(sum(CASE WHEN status IN ('paid','packed','shipped') THEN amount ELSE 0 END),0) AS sales FROM orders WHERE test=0").first()
  return reply({product,sender:sender?JSON.parse(sender.address):null,parcels,orders,stats,price,shipBy,liveShippo:!!env.SHIPPO_LIVE_TOKEN?.startsWith('shippo_live_'),open:settings(env).ready&&env.STORE_LAUNCH==='live-mo'&&Date.now()<Date.parse(shipBy+'T00:00:00Z')&&stats.committed<product.capacity,stripeReady:settings(env).ready,shippo:!!env.SHIPPO_TOKEN?.startsWith('shippo_test_')})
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
  const options=await rates(env,sender&&JSON.parse(sender.address),b,parcel||(b.qty===1?estimate:null),fetch,b.live===true)
  return reply({options,estimated:!parcel,subtotal:price*b.qty})
 }else if(path==='/api/fulfill'){
  requireValue(typeof b.id==='string'&&['paid','packed'].includes(b.status))
  const tracking=b.status==='packed'?String(b.tracking||'').trim():null
  if(b.status==='packed')requireValue(/^[A-Za-z0-9 -]{6,64}$/.test(tracking),'Add the carrier tracking number.')
  const row=await sql('SELECT ship_to FROM orders WHERE id=? AND test=0 AND status=?',b.id,b.status).first()
  requireValue(row,'This order changed. Refresh before continuing.',409)
  const address=JSON.parse(row.ship_to)
  requireValue(address.paidTotal&&address.street1,'Payment details are incomplete.',409)
  requireValue(!address.review||b.reviewed===true,'Please compare both addresses before packing.',409)
  const result=await sql('UPDATE orders SET status=?,tracking=? WHERE id=? AND test=0 AND status=?',b.status==='paid'?'packed':'shipped',tracking,b.id,b.status).run()
  requireValue(result.meta.changes===1,'Order already updated.',409)
 }else if(path==='/api/sample'){
  await sql("INSERT INTO orders(id,qty,email,amount,shipping,status,test,ship_to) VALUES (?,1,'demo@example.com',?,0,'reserved',1,'{}')",'DEMO-'+crypto.randomUUID(),price).run()
 }else if(path==='/api/advance'){
  const next={reserved:'paid',paid:'packed',packed:'shipped'}[b.status]
  requireValue(typeof next==='string'&&typeof b.id==='string')
  const r=await sql('UPDATE orders SET status=? WHERE id=? AND test=1 AND payment_ref IS NULL AND status=?',next,b.id,b.status).run()
  requireValue(r.meta.changes===1,'Only current sample orders can be advanced.',409)
 }else if(path==='/api/clear-samples'){
  await sql('DELETE FROM orders WHERE test=1 AND payment_ref IS NULL').run()
 }else return reply({error:'Not found'},404)
 return reply({ok:true})
 }catch(e){return e.safe?reply({error:e.message},e.code):reply({error:'Operation unavailable. Check database setup and inventory limits.'},503)}
}}

const storeSite='https://www.purephase.shop'
const shipBy='2027-03-01'
const estimate={qty:1,length:5,width:2,height:3,weight:12}
function settings(env){
 const key=env.STRIPE_LIVE_KEY,publishable=env.STRIPE_LIVE_PUBLIC
 const ready=!!(key?.startsWith('rk_live_')&&publishable?.startsWith('pk_live_')&&env.SHIPPO_LIVE_TOKEN?.startsWith('shippo_live_')&&env.STRIPE_LIVE_WEBHOOK?.startsWith('whsec_'))
 return {live:true,key,publishable,ready}
}
async function storefront(req,env,sql,path,origin){
 const cfg=settings(env)
 if(path.startsWith('/store/status/')&&req.method==='GET'){
  const id=path.slice('/store/status/'.length)
  requireValue(/^[a-f0-9-]{36}$/.test(id))
  const row=await sql('SELECT status FROM orders WHERE id=? AND test=0',id).first()
  requireValue(row,'Order not found.',404)
  return reply({live:true,status:row.status})
 }
 requireValue(cfg.ready&&env.STORE_LAUNCH==='live-mo'&&Date.now()<Date.parse(shipBy+'T00:00:00Z'),'Preorders are not open yet.',503)
 const sender=await sql('SELECT address FROM origin').first()
 const measured=await sql('SELECT * FROM parcels WHERE qty=1').first()
 const parcel=measured||estimate
 const stock=await sql("SELECT capacity-(SELECT coalesce(sum(qty),0) FROM orders WHERE test=0 AND status NOT IN ('cancelled','refunded')) AS left_now FROM product WHERE id=1").first()
 requireValue(!cfg.live||stock?.left_now>0,'This batch is fully reserved.',409)
 if(path==='/store/settings'&&req.method==='GET')return reply({shipBy,price,live:cfg.live,estimated:!measured})
 requireValue(['/store/rates','/store/start'].includes(path)&&req.method==='POST'&&req.headers.get('Origin')===origin&&req.headers.get('Content-Type')==='application/json','Invalid request.',403)
 await throttle(req,sql,'checkout',40)
 const raw=await req.text()
 requireValue(raw.length<=2048)
 let b
 try{b=JSON.parse(raw)}catch{}
 requireValue(b&&typeof b.name==='string'&&b.name.trim().length>1&&b.name.length<=80&&typeof b.email==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)&&b.email.length<=200,'Enter your name and email.')
 const dest=address(b)
 dest.name=b.name.trim()
 const options=await rates(env,sender&&JSON.parse(sender.address),dest,parcel,fetch,cfg.live)
 if(path==='/store/rates')return reply({options,price})
 const selected=options.find(o=>o.shipping===b.shipping&&o.service===b.service&&o.provider===b.provider)
 requireValue(selected,'Shipping changed. Please request fresh rates.',409)
 const id=crypto.randomUUID()
 const route=(selected.provider+' '+selected.service).slice(0,90)
 const params=new URLSearchParams({
  mode:'payment',ui_mode:'embedded',customer_email:b.email,client_reference_id:id,
  'payment_method_types[0]':'card','line_items[0][quantity]':'1',
  'line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(price),
  'line_items[0][price_data][product_data][name]':'PurePhase Balancing Facial Spray • 100 mL preorder',
  'shipping_options[0][shipping_rate_data][type]':'fixed_amount',
  'shipping_options[0][shipping_rate_data][display_name]':route,
  'shipping_options[0][shipping_rate_data][fixed_amount][amount]':String(selected.shipping),
  'shipping_options[0][shipping_rate_data][fixed_amount][currency]':'usd',
  'custom_text[submit][message]':cfg.live?'Preorder charged today. Ships by March 1, 2027.':'Test order only. No shipment.',
  'metadata[order_id]':id,'metadata[source]':'purephase','payment_intent_data[metadata][order_id]':id,
  return_url:origin+'/checkout?order='+id,expires_at:String(Math.floor(Date.now()/1000)+2100)
 })
 params.set('automatic_tax[enabled]','true')
 params.set('shipping_address_collection[allowed_countries][0]','US')
 params.set('line_items[0][price_data][tax_behavior]','exclusive')
 params.set('line_items[0][price_data][product_data][tax_code]','txcd_32050013')
 params.set('shipping_options[0][shipping_rate_data][tax_behavior]','exclusive')
 params.set('custom_text[shipping_address][message]','Confirm the same address used for your shipping quote. If the address changes, return for a new rate.')
 params.set('payment_intent_data[receipt_email]',b.email)
 let session
 try{
  const res=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+cfg.key,'Stripe-Version':'2024-06-20','Idempotency-Key':id,'Content-Type':'application/x-www-form-urlencoded'},body:params})
  if(res.ok)session=await res.json()
  else{
   const error=(await res.json()).error
   console.warn('Stripe session rejected',res.status,error?.code,error?.param)
  }
 }catch{}
 requireValue(session?.client_secret?.startsWith('cs_live_')&&session.livemode===true&&session.id?.startsWith('cs_live_'),'Stripe checkout is temporarily unavailable.',502)
 try{
  await sql("INSERT INTO orders(id,qty,email,payment_ref,amount,shipping,status,test,ship_to) VALUES(?,1,?,?,?,?,'reserved',?,?)",id,b.email,session.id,price,selected.shipping,cfg.live?0:1,JSON.stringify({...dest,route,shipBy})).run()
 }catch{requireValue(false,'Unable to reserve a bottle. Please check availability.',409)}
 return reply({clientSecret:session.client_secret,publishable:cfg.publishable})
}
async function webhook(req,env,sql){
 const raw=await req.text()
 const parts=(req.headers.get('Stripe-Signature')||'').split(',')
 const ts=Number(parts.find(v=>v.startsWith('t='))?.slice(2))
 requireValue(raw.length<200000&&Number.isInteger(ts)&&Math.abs(Date.now()/1000-ts)<300,'Invalid signature.',400)
 let event
 try{event=JSON.parse(raw)}catch{}
 const secret=event?.livemode===true?env.STRIPE_LIVE_WEBHOOK:env.STRIPE_TEST_WEBHOOK
 requireValue(secret?.startsWith('whsec_'),'Not configured.',503)
 const enc=new TextEncoder()
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify'])
 let valid=false
 for(const p of parts.filter(x=>/^v1=[\da-f]{64}$/i.test(x))){
  const bytes=Uint8Array.from(p.slice(3).match(/../g),v=>parseInt(v,16))
  if(await crypto.subtle.verify('HMAC',key,bytes,enc.encode(ts+'.'+raw)))valid=true
 }
 requireValue(valid,'Invalid signature.',400)
 const s=event.data?.object
 if(!['checkout.session.completed','checkout.session.expired'].includes(event.type)||s?.metadata?.source!=='purephase')return reply({ignored:true})
 const order=await sql('SELECT * FROM orders WHERE payment_ref=? AND id=?',s.id,s.metadata.order_id).first()
 if(!order&&event.type==='checkout.session.expired')return reply({ignored:true})
 requireValue(order&&s.livemode===event.livemode&&s.livemode===(order.test===0)&&s.client_reference_id===order.id,'Order mismatch.',409)
 const paid=event.type==='checkout.session.completed'
 if(paid)requireValue(s.payment_status==='paid'&&s.currency==='usd'&&s.amount_subtotal===order.amount&&s.total_details?.amount_shipping===order.shipping&&s.amount_total===order.amount+order.shipping+(s.total_details?.amount_tax||0),'Payment mismatch.',409)
 if(paid&&s.livemode){
  const ship=s.collected_information?.shipping_details||s.shipping_details
  const a=ship?.address
  const quote=JSON.parse(order.ship_to)
  const same=a&&a.country==='US'&&a.postal_code?.slice(0,5)===quote.zip?.slice(0,5)&&a.state===quote.state&&a.line1?.trim().toLowerCase()===quote.street1?.trim().toLowerCase()&&!a.line2
  const details={...quote,review:!same,confirmed:ship||null,paidTotal:s.amount_total,tax:s.total_details?.amount_tax||0,payment:s.payment_intent}
  await sql("UPDATE orders SET status='paid',ship_to=? WHERE id=? AND status='reserved'",JSON.stringify(details),order.id).run()
 }else await sql("UPDATE orders SET status=? WHERE id=? AND status='reserved'",paid?'paid':'cancelled',order.id).run()
 return reply({ok:true})
}
