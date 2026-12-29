const get=id=>document.getElementById(id),form=get('delivery')
const notice=t=>get('notice').textContent=t
const payload=()=>Object.fromEntries(new FormData(form))
async function api(path,body){
 const r=await fetch('/buy/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
 const data=await r.json()
 if(!r.ok)throw Error(data.error)
 return data
}
async function init(){
 const id=new URLSearchParams(location.search).get('order')
 if(id){
  const {status,test}=await api('status/'+encodeURIComponent(id))
  get('sandbox').hidden=!test
  notice((test?'Test mode. ':'')+(['paid','packed','shipped'].includes(status)?'Payment confirmed. Thank you for your preorder.':status==='cancelled'?'This checkout expired.':'Confirmation pending. Refresh in a moment. Please do not pay again.'))
  return
 }
 const cfg=await api('settings')
 get('sandbox').hidden=cfg.live
 notice('Review your address before choosing a rate.')
 get('date').textContent=cfg.live?'Charged today. Ships by March 1, 2027.':'Shipping estimate for one 12 oz package.'
 form.hidden=false
}
const choices=get('options')
form.oninput=()=>choices.replaceChildren()
form.onsubmit=async e=>{
 e.preventDefault()
 const b=payload()
 choices.replaceChildren()
 const submit=form.querySelector('button')
 submit.disabled=true
 try{
  const {options,price}=await api('rates',b)
  if(JSON.stringify(b)!==JSON.stringify(payload()))return
  for(const o of options){
   const btn=document.createElement('button')
   btn.type='button'
   btn.textContent=o.provider+' '+o.service+' • $'+(o.shipping/100).toFixed(2)+' shipping • $'+((o.shipping+price)/100).toFixed(2)+' before tax'
   const line=document.createElement('p')
   line.append(btn);choices.append(line)
   btn.onclick=async()=>{
    if(form.hidden||JSON.stringify(b)!==JSON.stringify(payload()))return
    form.hidden=true
    try{
     notice('Loading secure payment…')
     if(!window.Stripe)await new Promise((resolve,reject)=>{
      const script=document.createElement('script')
      script.src='https://js.stripe.com/v3/'
      script.onload=resolve
      script.onerror=()=>reject(Error('Payment form could not load.'))
      document.head.append(script)
     })
     const session=await api('start',{...b,...o})
     const checkout=await Stripe(session.publishable).initEmbeddedCheckout({fetchClientSecret:async()=>session.clientSecret})
     checkout.mount('#payment')
     notice('Deliver to '+b.name+' • '+b.street1+', '+b.city+', '+b.state+' '+b.zip)
     get('payment').scrollIntoView()
    }catch(error){form.hidden=false;choices.replaceChildren();notice(error.message)}
   }
  }
  notice('Choose a shipping option to continue.')
 }catch(error){notice(error.message)}finally{submit.disabled=false}
}
init().catch(e=>notice(e.message))
