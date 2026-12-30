import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import './build.mjs'
const {default:worker,rates}=await import('./worker.mjs')
const db=new DatabaseSync(':memory:')
const schema=readFileSync(new URL('schema.sql',import.meta.url),'utf8')
db.exec(schema)
db.exec(schema)
const env={ADMIN_PASSWORD:randomUUID(),DB:{prepare(sql){
 const s=db.prepare(sql)
 let args=[]
 return {bind(...a){args=a;return this},first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>({meta:s.run(...args)})}
}}}
const origin='https://operations.example.com'
let cookie=''
const loginTest=async password=>worker.fetch(new Request(origin+'/api/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({password})}),env)
assert.equal((await loginTest('wrong')).status,401)
const auth=await loginTest(env.ADMIN_PASSWORD)
assert.equal(auth.status,200)
assert.match(auth.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Strict/)
cookie=auth.headers.get('set-cookie').split(';')[0]
async function call(path,body,expected=200,key=cookie,source=origin){
 const res=await worker.fetch(new Request(origin+'/api/'+path,{
 method:body?'POST':'GET',headers:{Cookie:key,Origin:source,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env)
 const data=await res.json()
 assert.equal(res.status,expected,JSON.stringify(data))
 return data
}
for(const path of ['/','/admin.css','/admin.js']){
 const resp=await worker.fetch(new Request(origin+path),env)
 assert.equal(resp.status,200)
 const content=await resp.text()
 assert.ok(content.length>1000&&!content.includes(env.ADMIN_PASSWORD))
 if(path==='/admin.js')assert.ok(content.includes('/api/'))
}
await call('dashboard',null,401,'invalid')
await call('sample',{},403,env.ADMIN_PASSWORD,'https://example.org')
await call('checkout',{},404)
await call('product',{capacity:1,version:0,cost:300})
await call('product',{capacity:2,version:0,cost:300},409)
await call('sample',{})
let dash=await call('dashboard')
assert.equal(dash.stats.committed,0)
assert.equal(dash.orders.length,1)
for(const status of ['reserved','paid','packed'])await call('advance',{id:dash.orders[0].id,status})
assert.equal((await call('dashboard')).orders[0].status,'shipped')
const insert=db.prepare("INSERT INTO orders(id,email,amount,shipping,qty,status,ship_to,test,payment_ref) VALUES (?,'test@example.com',1499,500,1,'paid','{}',0,?)")
insert.run('one','test1')
assert.throws(()=>insert.run('two','test2'),/Batch full/)
await call('advance',{id:'one',status:'paid'},409)
await call('clear-samples',{})
dash=await call('dashboard')
assert.equal(dash.orders.length,1)
assert.equal(dash.stats.sales,1499)
assert.equal(dash.stats.committed,1)
const sender={street1:'1 Example St',city:'Test',state:'MO',zip:'00000'}
const box={length:8,width:4,height:4,weight:13,qty:1}
await call('sender',sender)
await call('box',{...box,weight:0},400)
await call('box',box)
await call('quote',{...sender,qty:1},503)
const testEnv={SHIPPO_TOKEN:'shippo_test_example'}
await assert.rejects(rates(testEnv,sender,sender,null),/measured/)
await assert.rejects(rates(testEnv,sender,sender,box,async()=>new Response('',{status:500})),/Shippo/)
const list=await rates(testEnv,sender,sender,box,async(url,init)=>{
 assert.equal(url,'https://api.goshippo.com/shipments/')
 const body=JSON.parse(init.body)
 assert.equal(body.parcels[0].mass_unit,'oz')
 assert.equal(body.parcels[0].weight,'13')
 assert.equal(body.async,false)
 return Response.json({rates:['6.00','4.59','-2','bad'].map(amount=>({amount,currency:'USD',provider:'USPS',servicelevel:{name:'Ground'},object_id:'sample'}))})
})
assert.equal(list.map(x=>x.shipping).join(','),'459,600')
const {webcrypto}=await import('node:crypto')
const now=Math.floor(Date.now()/1000)
const secret='whsec_'+randomUUID()
await call('product',{capacity:2,version:1,cost:300})
const fixture={...env,STRIPE_LIVE_KEY:'rk_live_dummy',STRIPE_LIVE_PUBLIC:'pk_live_dummy',SHIPPO_LIVE_TOKEN:'shippo_live_dummy',STRIPE_LIVE_WEBHOOK:secret,STORE_LAUNCH:'live-mo'}
const shop='https://www.purephase.shop'
const preview=(path,method='GET',site=shop,config=fixture)=>worker.fetch(new Request(origin+path,{method,headers:{Origin:site}}),config)
assert.equal((await preview('/store/settings')).headers.get('access-control-allow-origin'),shop)
assert.equal((await preview('/store/start','OPTIONS')).status,204)
assert.equal((await preview('/api/dashboard')).headers.get('access-control-allow-origin'),null)
assert.equal((await preview('/store/start','OPTIONS','https://example.com')).headers.get('access-control-allow-origin'),null)
assert.equal((await preview('/store/settings','GET',shop,{...fixture,STORE_LAUNCH:'closed'})).status,503)
const simulated=async(url,init)=>{
 if(url.endsWith('/shipments/'))return Response.json({rates:[{provider:'USPS',currency:'USD',amount:'5.50',servicelevel:{name:'Ground'},object_id:'simulated'}]})
 assert.equal(init.body.get('automatic_tax[enabled]'),'true')
 assert.equal(init.body.get('shipping_address_collection[allowed_countries][0]'),'US')
 assert.equal(init.body.get('line_items[0][price_data][product_data][tax_code]'),'txcd_32050013')
 assert.equal(init.body.get('shipping_options[0][shipping_rate_data][fixed_amount][amount]'),'550')
 assert.ok(init.body.get('return_url').startsWith(shop+'/checkout?order='))
 assert.equal(init.body.get('line_items[0][price_data][unit_amount]'),'1499')
 return Response.json({client_secret:'cs_live_dummy_secret',id:'cs_live_dummy',livemode:true})
}
const post=async(path,data,headers={})=>worker.fetch(new Request(origin+path,{method:'POST',headers:{Origin:shop,'Content-Type':'application/json',...headers},body:JSON.stringify(data)}),fixture)
const payload={...sender,name:'Example Customer',email:'sample@example.com',shipping:550,service:'Ground',provider:'USPS'}
const prev=globalThis.fetch
try{
 globalThis.fetch=simulated
 assert.equal((await post('/store/start',{...payload,shipping:1})).status,409)
 assert.equal((await post('/store/start',payload,{Origin:shop})).status,200)
 const order=db.prepare("SELECT * FROM orders WHERE payment_ref='cs_live_dummy'").get()
 assert.equal(order.status,'reserved')
 const session={id:order.payment_ref,livemode:true,client_reference_id:order.id,payment_status:'paid',currency:'usd',amount_subtotal:1499,amount_total:2200,total_details:{amount_shipping:550,amount_tax:151},collected_information:{shipping_details:{name:'Sample',address:{country:'US',line1:sender.street1,postal_code:sender.zip,state:sender.state}}},metadata:{source:'purephase',order_id:order.id}}
 const evt={type:'checkout.session.completed',livemode:true,data:{object:session}}
 assert.equal((await post('/stripe/webhook',evt)).status,400)
 const enc=new TextEncoder()
 const h=await webcrypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const sig=Array.from(new Uint8Array(await webcrypto.subtle.sign('HMAC',h,enc.encode(now+'.'+JSON.stringify(evt))))).map(n=>n.toString(16).padStart(2,'0')).join('')
 for(let i=0;i<2;i++)assert.equal((await post('/stripe/webhook',evt,{'Stripe-Signature':'t='+now+',v1='+sig})).status,200)
 assert.equal(db.prepare("SELECT status FROM orders WHERE payment_ref='cs_live_dummy'").get().status,'paid')
 const settled=(await call('dashboard')).orders.find(o=>o.id===order.id)
 assert.equal(JSON.parse(settled.ship_to).paidTotal,2200)
 assert.equal(JSON.parse(settled.ship_to).tax,151)
 await call('fulfill',{id:order.id,status:'paid'})
 await call('fulfill',{id:order.id,status:'paid'},409)
 await call('fulfill',{id:order.id,status:'packed',tracking:'12345678'})
 assert.equal((await (await preview('/store/status/'+order.id)).json()).status,'shipped')
 assert.equal((await preview('/store/settings')).status,409)
}finally{globalThis.fetch=prev}

await call('logout',{})
await call('dashboard',null,401)
for(let i=0;i<6;i++)assert.equal((await loginTest('wrong')).status,401)
assert.equal((await loginTest(env.ADMIN_PASSWORD)).status,429)
assert.equal((await worker.fetch(new Request(origin+'/store/settings',{headers:{Origin:shop}}),{...fixture,STORE_LAUNCH:'closed',TAX_REVIEWED:'yes',STRIPE_LIVE_KEY:'rk_live_dummy',STRIPE_LIVE_PUBLIC:'pk_live_dummy',STRIPE_LIVE_WEBHOOK:secret,SHIPPO_LIVE_TOKEN:'shippo_live_dummy'})).status,503)
db.close()
export const result='Passed authentication, origin, inventory, simulation, assets, rate handling checkout totals, invalid signatures and duplicate webhook tests'
