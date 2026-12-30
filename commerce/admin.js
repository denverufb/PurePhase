'use strict'
const $=id=>document.getElementById(id)
const money=n=>(n/100).toLocaleString('en-US',{style:'currency',currency:'USD'})
let version
for(const node of document.querySelectorAll('.address')) node.append($('fields').content.cloneNode(true))
function add(parent,tag,text){const el=document.createElement(tag);el.textContent=text;parent.append(el);return el}
async function api(path,body){
 const res=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error'})
 const data=await res.json()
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
async function render(){
 const {product,orders,stats,price,parcels,sender,shippo,liveShippo,open}=await api('dashboard')
 $('launch').textContent=open?'Preorders open':'Checkout closed'
 version=product.version
 $('login').hidden=true
 $('app').hidden=$('logout').hidden=false
 $('sales').textContent=money(stats.sales)
 $('count').textContent=stats.orders
 $('committed').textContent=stats.committed
 $('left').textContent=product.capacity-stats.committed
 $('product').elements.capacity.value=product.capacity
 $('product').elements.cost.value=product.unit_cost===null?'':product.unit_cost/100
 $('margin').textContent=product.unit_cost===null?'Add your cost':money(price-product.unit_cost)
 $('rows').replaceChildren()
 $('empty').hidden=orders.length>0
 for(const o of orders){
  const tr=add($('rows'),'tr','')
  for(const v of [o.test?'Sample '+o.id.slice(5,11):o.id,o.email,o.qty,money(o.amount),money(o.shipping),o.status,o.tracking||'—'])add(tr,'td',v)
  const td=add(tr,'td','')
  if(!o.test){
   const dest=JSON.parse(o.ship_to||'{}')
   const box=add(td,'details','')
   add(box,'summary','View order')
   const ship=dest.confirmed,a=ship?.address
   if(dest.review)add(box,'strong','Check address against the original quote')
   if(a)add(box,'p',[ship.name,a.line1,a.line2,a.city,a.state,a.postal_code,a.country].filter(Boolean).join(', '))
   add(box,'p',[a?'Quoted for':'Delivery',dest.name,dest.street1,dest.city,dest.state,dest.zip].filter(Boolean).join(' · '))
   add(box,'p',[dest.route,dest.shipBy&&'Ship by '+dest.shipBy].filter(Boolean).join(' · '))
   if(dest.paidTotal){
    add(box,'p','Tax '+money(dest.tax)+' · Paid '+money(dest.paidTotal))
    add(box,'p',dest.payment||'')
    if(['paid','packed'].includes(o.status)){
     const packing=o.status==='paid'
     add(box,'button',packing?'Mark packed':'Add tracking and mark shipped').onclick=()=>act(async()=>{
      if(dest.review&&!confirm('Have you checked the delivery address and postage difference?'))return
      const tracking=packing?null:prompt('Enter the carrier tracking number')
      if(!packing&&!tracking)return
      if(confirm(packing?'Mark this order packed?':'Mark this order shipped with '+tracking+'?'))await save('fulfill',{id:o.id,status:o.status,tracking,reviewed:true})
     })
    }
   }
   continue
  }
  const label={reserved:'Simulate payment',paid:'Mark packed',packed:'Simulate shipping'}[o.status]
  if(o.test&&label)add(td,'button',label).onclick=()=>act(()=>save('advance',{id:o.id,status:o.status}))
 }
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
 $('quote').elements.mode.options[1].disabled=!liveShippo
 if(liveShippo)$('quote').elements.mode.value='live'
 if(sender)for(const k of ['street1','state','city','zip'])$('sender').elements[k].value=sender[k]||''
 $('connection').textContent=!shippo?'Shippo test key needed.':!sender?.street1?'Add a sender address.':liveShippo?'Live rates available.':'Test key configured.'
 $('rate').disabled=!(shippo&&sender?.street1)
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
action('sample',()=>save('sample',{}))
action('clear',()=>{if(confirm('Clear all sample orders?'))return save('clear-samples',{})})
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
