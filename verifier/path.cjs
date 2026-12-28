'use strict'
const {chromium} = require('playwright')
const assert = require('node:assert/strict')
const {randomBytes} = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const [web,api,dest] = process.argv.slice(2)
const orders=api+'/api/work-orders'
const allowed=new Set([api,new URL(web).origin])
const events=[],errors=[]
const start=performance.now()
const record=(event,data={})=>events.push({seq:events.length+1,ms:+(performance.now()-start).toFixed(1),event,...data})
async function launch(){
  const options=process.env.CHROME_PATH?[{executablePath:process.env.CHROME_PATH}]:[{channel:'chrome'},{channel:'msedge'},{}]
  for(const opt of options) {
    try {return await chromium.launch({...opt,headless:true,args:['--disable-background-networking']})}
    catch(e){if(opt===options.at(-1))throw e}
  }
}
async function http(suffix,body) {
  const res=await fetch(orders+suffix,{redirect:'error',...(body?{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
  }:{})})
  assert.equal(res.status,body?201:200)
  return res.json()
}
const visible=(p,key)=>p.locator('[data-testid="'+key+'"]:visible').first()
const byId=(p,id)=>p.locator('[data-order="'+id+'"]:visible').first()
const shot=(p,name)=>p.screenshot({path:path.join(dest,name+'.png')})
async function tap(p,button,label) {
  await button.waitFor()
  await button.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}))
  const b=await button.boundingBox()
  const x=b.x+b.width/2,y=b.y+b.height/2
  const hit=await button.evaluate((el,{x,y})=>el.contains(document.elementFromPoint(x,y)),{x,y})
  record('center-tap',{label,x,y,width:b.width,height:b.height,hit})
  assert(b.width>=44 && b.height>=44 && x>0 && x<844 && y>0 && y<390 && hit,label)
  await p.touchscreen.tap(x,y)
}
async function route(page) {
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url())
    if(!allowed.has(u.origin)){errors.push('nonlocal');return r.abort()}
    if(u.origin===api)record('request',{method:req.method(),path:decodeURIComponent(u.pathname+u.search),
      ...(req.method()==='PATCH'?{data:req.postDataJSON()}:{})})
    return r.continue()
  })
  page.on('response',res=>{
    if(res.url().startsWith(orders))record('response',{status:res.status(),path:decodeURIComponent(res.url().slice(api.length))})
  })
  await page.goto(web)
}
async function run(browser){
  const probe=await http('',{title:'接地复查 '+randomBytes(4).toString('hex'),station:'青石变电站',zone:'母线区',
    priority:'常规',status:'待处理',region:'东区',assignee:'巡检甲',due:'2026-12-31T12:00'})
  const id=probe.id
  const desk=await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'})
  await route(desk)
  const code=await byId(desk,id).getByTestId('code').innerText()
  assert.equal(code,'FP-'+String(id).padStart(4,'0'))
  const title=await byId(desk,id).getByTestId('title').innerText()
  assert.equal(title,probe.title)
  const detail=await http('/'+id)
  assert.deepEqual(detail,probe)
  record('desktop-and-http',{code,id,title,detail})
  await shot(desk,'desktop')
  for(const format of ['csv','json']) {
    const [download]=await Promise.all([desk.waitForEvent('download'),visible(desk,'export-'+format).click()])
    const raw=fs.readFileSync(await download.path(),'utf8').replace(/^\uFEFF/,'')
    if(format==='json') {
      const item=JSON.parse(raw).find(o=>o.id===id)
      assert.deepEqual(item,probe)
      record('json-export',{item})
    } else {
      const [head,...lines]=raw.trim().split(/\r?\n/)
      const line=lines.find(s=>s.startsWith('"'+id+'",'))
      assert.equal(head,'id,title,station,zone,region,priority,status,assignee,due,note')
      assert.equal(line,head.split(',').map(k=>'"'+probe[k]+'"').join(','))
      record('csv-export',{head,line})
    }
  }
  await desk.close()
  const p=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,serviceWorkers:'block'})
  p.setDefaultTimeout(4500)
  await route(p)
  const card=byId(p,id)
  const press=key=>tap(p,card.getByTestId(key),key)
  const changed=async(key,value,action)=>{
    const [reply]=await Promise.all([p.waitForResponse(res=>res.url()===orders && res.request().method()==='PATCH'),action()])
    assert.equal(reply.status(),200)
    const saved=await http('/'+id)
    record('readback',{id,key,value:saved[key]})
    assert.equal(saved[key],value)
  }
  await press('assign')
  await changed('assignee','林舟',()=>tap(p,p.getByRole('button',{name:'林舟',exact:true}),'assignee'))
  await card.getByText('林舟',{exact:true}).waitFor()
  await changed('priority','紧急',()=>press('escalate'))
  await card.getByText('紧急',{exact:true}).waitFor()
  await shot(p,'touch')
  await press('open')
  assert.equal(await visible(p,'detail-code').innerText(),code)
  await tap(p,visible(p,'close'),'close')
  await changed('archived',1,()=>press('archive'))
  await card.waitFor({state:'hidden'})
  assert(!(await http('?page_size=100')).items.some(o=>o.id===id))
  assert.deepEqual(errors,[])
  record('removed-from-active-list',{id})
  fs.writeFileSync(path.join(dest,'path.json'),JSON.stringify({
    utc:new Date().toISOString(),engine:browser.version(),status:'PASS',id,events
  },null,2)+'\n')
  console.log('PASS',code,'HTTP, rendered ID, CSV, JSON, center taps, persisted archive')
}
;(async()=>{
  const browser=await launch()
  try {await run(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

