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
const env={ADMIN_TOKEN:randomUUID(),DB:{prepare(sql){
 const s=db.prepare(sql)
 let args=[]
 return {bind(...a){args=a;return this},first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>({meta:s.run(...args)})}
}}}
const origin='https://operations.example.com'
async function call(path,body,expected=200,key=env.ADMIN_TOKEN,source=origin){
 const res=await worker.fetch(new Request(origin+'/api/'+path,{
 method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,Origin:source,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env)
 const data=await res.json()
 assert.equal(res.status,expected,JSON.stringify(data))
 return data
}
for(const path of ['/','/admin.css','/admin.js']){
 const resp=await worker.fetch(new Request(origin+path),env)
 assert.equal(resp.status,200)
 const content=await resp.text()
 assert.ok(content.length>1000&&!content.includes(env.ADMIN_TOKEN))
 if(path==='/admin.js')assert.ok(content.includes('/api/'))
}
await call('dashboard',null,401,'invalid')
await call('sample',{},403,env.ADMIN_TOKEN,'https://example.org')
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
 return Response.json({rates:['6.00','4.59','-2','bad'].map(amount=>({amount,currency:'USD',object_id:'sample'}))})
})
assert.equal(list.map(x=>x.shipping).join(','),'459,600')
db.close()
export const result='Passed authentication, origin, inventory, simulation, assets, rate handling and disabled checkout tests'
