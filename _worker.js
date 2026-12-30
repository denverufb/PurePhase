const host='https://www.purephase.shop'
const backend='https://purephase-operations.aereon-14c.workers.dev'
const allowed=new Set(['login','logout','dashboard','fulfill','quote','sender','box','product','delivered'])
export default {
 async fetch(req,env){
  const u=new URL(req.url)
  if(!u.pathname.startsWith('/admin/api/'))return env.ASSETS.fetch(req)
  const action=u.pathname.slice('/admin/api/'.length)
  if(u.origin!==host||!allowed.has(action)||u.search)return new Response(null,{status:404})
  const post=action!=='dashboard'
  if(req.method!==(post?'POST':'GET')||post&&(req.headers.get('origin')!==host||req.headers.get('content-type')!=='application/json'))return new Response(null,{status:403})
  const headers=new Headers({'Content-Type':'application/json'})
  if(post)headers.set('Origin',backend)
  const session=(req.headers.get('cookie')||'').match(/(?:^|; *)__Host-pp=[a-f0-9-]{72}(?=;|$)/)
  if(session)headers.set('cookie',session[0].replace(/^; */,''))
  const res=await fetch(backend+'/api/'+action,{method:req.method,headers,body:post?req.body:undefined,redirect:'manual'})
  if(!res.headers.get('content-type')?.includes('application/json'))return Response.json({error:'Operations temporarily unavailable.'},{status:502})
  const out=new Headers({'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'})
  const cookie=res.headers.get('set-cookie')
  if(['login','logout'].includes(action)&&cookie?.startsWith('__Host-pp='))out.set('Set-Cookie',cookie)
  return new Response(res.body,{status:res.status,headers:out})
 }
}
