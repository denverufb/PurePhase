'use strict'
const $=id=>document.getElementById(id)
const money=n=>(n/100).toLocaleString('en-US',{style:'currency',currency:'USD'})
let version
for(const node of document.querySelectorAll('.address')) node.append($('fields').content.cloneNode(true))
function add(parent,tag,text){const el=document.createElement(tag);el.textContent=text;parent.append(el);return el}
async function api(path,body){
 const res=await fetch('/admin/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error'})
 const data=await res.json()
 if(res.status===401&&!$('app').hidden){$('app').hidden=$('logout').hidden=true;$('login').hidden=false;orderData=[];$('rows').replaceChildren()}
 if(!res.ok)throw Error(data.error||'Request failed.')
 return data
}
async function act(fn){
 $('notice').textContent=''
 try{await fn()}catch(e){$('notice').textContent=e.message}
}
function action(id,fn){$(id).onclick=()=>act(fn)}
function submit(id,fn){
 const form=$(id)
 form.onsubmit=e=>{
  e.preventDefault()
  const btn=form.querySelector('button')
  btn.disabled=true
  act(()=>fn(Object.fromEntries(new FormData(form)))).finally(()=>{btn.disabled=false})
 }
}
for(const b of document.querySelectorAll('[data-page]'))b.onclick=()=>{
 for(const p of document.querySelectorAll('.page'))p.hidden=p.id!==b.dataset.page
 for(const n of document.querySelectorAll('[data-page]'))n.setAttribute('aria-pressed',String(n===b))
 $('notice').textContent=''
}
let generation=0, orderData=[]
async function render(auto=false){
 const seq=++generation
 const {product,orders:allOrders,stats,price,parcels,sender,shippo,liveShippo,open}=await api('dashboard')
 if(seq!==generation||auto&&($('orders').hidden||document.hidden))return
 const paid=o=>['paid','packed','shipped'].includes(o.status)
 const orders=allOrders.filter(o=>!o.test&&paid(o))
 $('sync').textContent='Auto-refresh every 30 seconds · Last checked '+new Date().toLocaleTimeString()
 $('launch').textContent=open?'Preorders open':'Checkout closed'
 if(!auto)version=product.version
 $('login').hidden=true
 $('app').hidden=$('logout').hidden=false
 $('sales').textContent=money(stats.sales)
 $('count').textContent=allOrders.filter(o=>!o.test&&paid(o)).length
 $('committed').textContent=orders.filter(o=>o.status!=='shipped').length
 $('left').textContent=product.capacity-stats.committed
 if(!auto){
 $('product').elements.capacity.value=product.capacity
 $('product').elements.cost.value=product.unit_cost===null?'':product.unit_cost/100
 $('margin').textContent=product.unit_cost===null?'Add your cost':money(price-product.unit_cost)
 }
 orderData=orders
 draw()
 if(auto)return
 $('sizes').replaceChildren()
 const qty=$('quote').elements.qty
 qty.replaceChildren()
 for(const p of parcels){
  add($('sizes'),'p',p.qty+' × spray · '+[p.length,p.width,p.height].join(' × ')+' in · '+p.weight+' oz')
  add(qty,'option',p.qty).value=p.qty
 }
 if(!parcels.some(p=>p.qty===1)){
  add(qty,'option','1 (estimate)').value=1
  add($('sizes'),'p','Provisional • 5 × 2 × 3 in · 12 oz. Save a measured one-bottle parcel to replace this estimate.')
 }
 $('quote').elements.mode.options[0].disabled=!liveShippo
 if(liveShippo)$('quote').elements.mode.value='live'
 if(sender)for(const k of ['street1','state','city','zip'])$('sender').elements[k].value=sender[k]||''
 $('connection').textContent=!sender?.street1?'Add a sender address.':liveShippo?'Live rates available.':'Live shipping unavailable.'
 $('rate').disabled=!(liveShippo&&sender?.street1)
 $('results').replaceChildren()
}
async function save(path,b){
 await api(path,b)
 await render()
 $('notice').textContent='Saved.'
}
submit('login',async()=>{const password=$('password').value;$('password').value='';await api('login',{password});await render()})
action('logout',async()=>{await api('logout',{});location.reload()})
action('refresh',render)
submit('product',b=>save('product',{capacity:+b.capacity,cost:b.cost===''?null:Math.round(Number(b.cost)*100),version}))
submit('sender',b=>save('sender',b))
submit('box',b=>save('box',Object.fromEntries(Object.entries(b).map(([k,v])=>[k,Number(v)]))))
$('quote').oninput=()=>$('results').replaceChildren()
submit('quote',async b=>{
 $('results').replaceChildren()
 const current=JSON.stringify(b)
 const {options,subtotal,estimated}=await api('quote',{...b,qty:+b.qty,live:b.mode==='live'})
 if(current!==JSON.stringify(Object.fromEntries(new FormData($('quote')))))return
 add($('results'),'p',b.mode.toUpperCase()+(estimated?' · estimated box and weight':' · saved parcel'))
 for(const o of options)add($('results'),'p',[o.provider,o.service,money(o.shipping)+' shipping',money(o.shipping+subtotal)+' total'].join(' · '))
})


function draw(){
 const query=$('search').value.toLowerCase().trim()
 const filter=$('filter').value
 const rows=$('rows')
 rows.replaceChildren()
 for(const o of orderData){
  const d=JSON.parse(o.ship_to||'{}')
  const ship=d.confirmed,a=ship?.address
  const name=ship?.name||d.name||'Check address'
  const lines=a?[a.line1,a.line2,a.city+', '+a.state+' '+a.postal_code,a.country]:[d.street1,d.city,d.state,d.zip]
  const state=d.deliveredAt?'Delivered':o.status==='shipped'?'Shipped':'Preparing'
  if((filter&&state!==filter)||![o.id,name,o.email,o.tracking,...lines].join(' ').toLowerCase().includes(query))continue
  const row=add(rows,'tr','')
  const cell=()=>add(row,'td','')
  const ref=cell()
  add(ref,'b','#'+o.id.slice(0,8).toUpperCase()).title=o.id
  add(ref,'div',o.created.slice(0,10))
  add(ref,'div',o.qty+' × 100 mL')
  const customer=cell()
  add(customer,'b',name)
  add(customer,'div',o.email)
  const destination=cell()
  add(destination,'div',lines.filter(Boolean).join('\n'))
  if(d.review){
   add(destination,'b','Verify address').className='review'
   add(destination,'div','Quoted for '+[d.street1,d.city,d.state,d.zip].join(', '))
  }
  const payment=cell()
  add(payment,'b',money(d.paidTotal||o.amount+o.shipping))
  add(payment,'div','Shipping '+money(o.shipping))
  add(payment,'div','Tax '+money(d.tax||0))
  const status=cell()
  add(status,'span',state).className='badge '+state
  add(status,'div',d.route||'')
  if(o.tracking)add(status,'div',o.tracking)
  const buttons=cell()
  const button=(title,fn)=>{const b=add(buttons,'button',title);b.onclick=()=>act(async()=>{b.disabled=true;try{await fn()}finally{b.disabled=false}})}
  if(a?.line1&&d.paidTotal){
   button('Packing slip',()=>printSlip(o,d))
   button('Address label',()=>printSlip(o,d,true))
  }
  if(state==='Preparing'&&a?.line1)button('Mark shipped',async()=>{
   if(d.review&&!confirm('Have you verified the shipping address and postage difference?'))return
   const tracking=prompt('Enter the carrier tracking number after handing the parcel to the carrier.')?.trim()
   if(!tracking)return
   if(!/^[A-Za-z0-9 -]{6,64}$/.test(tracking))throw Error('Check the tracking number.')
   if(!confirm('Mark this order shipped with '+tracking+'?'))return
   if(o.status==='paid')await api('fulfill',{id:o.id,status:'paid',reviewed:true})
   await save('fulfill',{id:o.id,status:'packed',tracking,reviewed:true})
  })
  if(state==='Shipped')button('Mark delivered',async()=>{
   if(confirm('Has the carrier confirmed delivery for this order?'))await save('delivered',{id:o.id})
  })
 }
 $('empty').hidden=!!rows.children.length
 $('empty').firstElementChild.textContent=orderData.length?'No matching orders':'No paid orders yet'
}
$('search').oninput=draw
$('filter').onchange=draw
function printSlip(o,d,label=false){
 if(d.review&&!confirm('The delivery address differs from the quote. Have you verified the address shown by Stripe?'))return
 const {name,address:a}=d.confirmed
 const slip=add(document.body,'article','')
 slip.id='slip'
 add(slip,'h1','PurePhase')
 add(slip,'strong',label?'ADDRESS LABEL · POSTAGE REQUIRED':'PACKING SLIP')
 add(slip,'p','Order '+o.id)
 add(slip,'h2','Ship to')
 add(slip,'p',[name||d.name,a.line1,a.line2,a.city+', '+a.state+' '+a.postal_code,a.country].filter(Boolean).join('\n'))
 if(!label){
 add(slip,'h2','Items')
 add(slip,'p',o.qty+' × Balancing Facial Spray · 100 mL')
 add(slip,'h2','Shipping')
 add(slip,'p',[d.route,o.tracking&&'Tracking '+o.tracking].filter(Boolean).join('\n'))
 add(slip,'p','Thank you for your preorder! • purephase.shop')
 add(slip,'small','Packing slip only. Postage must be purchased separately.')
 }
 window.addEventListener('afterprint',()=>slip.remove(),{once:true})
 window.print()
}

function poll(){
 if(document.hidden||$('app').hidden||$('orders').hidden)return
 render(true).catch(()=>{$('sync').textContent='Refresh failed. Reload to sign in again.'})
}
setInterval(poll,30000)
document.addEventListener('visibilitychange',poll)
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
render().catch(()=>{$('login').hidden=false})
