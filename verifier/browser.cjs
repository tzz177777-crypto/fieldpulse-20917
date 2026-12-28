'use strict'
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const [web, api, output] = process.argv.slice(2)
const results = []
const errors = []
const dims = {desktop:[1440,900], tablet:[768,1024], portrait:[390,844], landscape:[844,390]}
const random = () => crypto.randomBytes(6).toString('hex')
const url = api + '/api/work-orders'
const tid = key => '[data-testid="' + key + '"]'
const find = (parent,key) => parent.locator(tid(key)+':visible').first()
const rows = p => p.locator('[data-order]:visible')
const row = (p,id) => p.locator('[data-order="'+id+'"]:visible').first()
const orderCode = id => 'FP-' + String(id).padStart(4,'0')
const screenshot = (p,name) => p.screenshot({path:path.join(output,'screenshots',name+'.png')})
const ids = async p => rows(p).evaluateAll(elements => elements.map(el => Number(el.dataset.order)))
const delay = ms => new Promise(resolve => setTimeout(resolve,ms))
async function until(check, label) {
  for (let n=0; n<35; n++) {
    if (await check()) return
    await delay(45)
  }
  throw Error('Timed out: '+label)
}

async function check(name, fn) {
  try {
    const detail = await fn()
    results.push({name, passed:true, detail:detail || 'OK'})
  } catch (e) {
    results.push({name, passed:false, detail:e.message.replace(/\x1B\[[0-9;]*m/g,'').slice(0,560)})
  }
}

async function apiCall(suffix='', data) {
  const response = await fetch(url+suffix, data ? {
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)
  } : {})
  assert.equal(response.status, data ? 201 : 200)
  return response.json()
}

async function launch() {
  const options = process.env.CHROME_PATH ? [{executablePath:process.env.CHROME_PATH}]
    : [{channel:'chrome'},{channel:'msedge'},{}]
  const failures = []
  for (const option of options) {
    try { return await chromium.launch({headless:true, args:['--disable-crash-reporter'], ...option}) }
    catch(e) { failures.push(e.message.split('\n')[0]) }
  }
  throw Error('Set CHROME_PATH to a Chromium executable. '+failures.join(' | '))
}

async function open(browser, kind, fixed=false) {
  const [width,height]=dims[kind]
  const page=await browser.newPage({viewport:{width,height}, hasTouch:kind!=='desktop',
    isMobile:kind!=='desktop' && !fixed, acceptDownloads:true, serviceWorkers:'block'})
  page.setDefaultTimeout(1800)
  page.setDefaultNavigationTimeout(6000)
  page.on('pageerror',e => errors.push(e.message))
  page.responses=[]
  page.on('response',res => {
    if (res.url().startsWith(url+'?') && res.request().method()==='GET') page.responses.push(res)
  })
  await page.route('**/*',route => {
    const target = new URL(route.request().url())
    if (target.origin===new URL(web).origin || target.origin===api) return route.continue()
    errors.push('Nonlocal request '+target.origin)
    return route.abort()
  })
  await page.addInitScript(() => {
    function mark() {
      const el = [...document.querySelectorAll('[data-order] [data-testid=open]')].find(el => {
        const b = el.getBoundingClientRect()
        return b.width && b.height && el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
      })
      if (el) window.firstReady = performance.now()
      else requestAnimationFrame(mark)
    }
    requestAnimationFrame(mark)
  })
  await page.goto(web, {waitUntil:'domcontentloaded'})
  await rows(page).first().waitFor()
  return page
}

// Only vertical scrolling is allowed. Probe the painted text at both ends
// of each line as well as the actual hit target. A clipped parent, ellipsis,
// zero opacity, an overlay, or a hidden replacement must not manufacture a pass.
async function geometry(locator, touch=false, text=null) {
  assert(await locator.count(),'Missing '+locator)
  const issue=await locator.evaluate((el,{touch,text}) => {
    const fail = reason => (el.dataset.testid || el.tagName) + ': ' + reason
    if (!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) return fail('invisible')
    let b=el.getBoundingClientRect()
    if (b.top<75 || b.bottom>innerHeight) {
      window.scrollBy(0,b.top+b.height/2-innerHeight/2)
      b=el.getBoundingClientRect()
    }
    const bounds = r => r.width>0 && r.height>0 && r.left>=-0.1 &&
      r.right<=innerWidth+0.1 && r.top>=-0.1 && r.bottom<=innerHeight+0.1
    if (!bounds(b)) return fail('outside viewport '+JSON.stringify(b.toJSON()))
    if (touch && (b.width<44 || b.height<44 || el.disabled)) return fail('touch '+b.width+' x '+b.height)
    const hit = (x,y) => {
      const top = document.elementsFromPoint(x,y)[0]
      return !!top && el.contains(top)
    }
    if (!hit(b.x+b.width/2,b.y+b.height/2)) return fail('center occluded')
    if (text!==null) {
      if (el.innerText.trim()!==text) return fail('text mismatch')
      const css=getComputedStyle(el)
      if (parseFloat(css.fontSize)<10 || css.color==='rgba(0, 0, 0, 0)' ||
          el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+1) return fail('text clipped')
      const r=document.createRange()
      r.selectNodeContents(el)
      for (const line of r.getClientRects()) {
        if (!bounds(line) || ![0.08,0.5,0.92].every(k=>hit(line.x+line.width*k,line.y+line.height/2)))
          return fail('text offscreen or covered')
      }
    }
    return null
  },{touch,text})
  assert(!issue,issue || '')
}

async function visibleOrder(p, sample, desktop) {
  const item = row(p,sample.id)
  assert(await item.count(),'Random order missing')
  if (desktop) await item.hover()
  for (const field of ['code','title','station','zone','priority','status','assignee']) {
    await geometry(item.getByTestId(field), false, field==='code' ? orderCode(sample.id) : sample[field])
  }
  for (const key of ['open','assign','escalate','archive']) await geometry(item.getByTestId(key))
  assert.equal(await p.evaluate(()=>scrollX),0)
}

async function tapSheet(p) {
  const button = find(p,'filters')
  await geometry(button,true)
  await button.tap()
  const sheet=find(p,'mobile-filter-drawer')
  await sheet.waitFor()
  const b=await sheet.boundingBox()
  const {width,height}=p.viewportSize()
  assert(b.x>=0 && b.x+b.width<=width+1 && b.y>=0 && Math.abs(b.y+b.height-height)<2,'Not a bottom sheet')
  const buttons=sheet.getByRole('button')
  assert(await buttons.count()>=10,'Missing chips')
  for (const control of await buttons.all()) await geometry(control,true)
  return sheet
}

function compact(page, predicate=()=>true) {
  const found=page.responses.findLast(res => {
    const params = new URL(res.url()).searchParams
    return res.status()===200 && params.get('view')==='compact' &&
      Number(params.get('limit'))>0 && params.has('cursor') && predicate(params)
  })
  assert(found,'Missing actual compact request with limit/cursor')
  return found
}

async function sameRows(page, payload) {
  const want=payload.items.map(o=>o.id)
  assert(want.length)
  await until(async () => JSON.stringify(await ids(page))===JSON.stringify(want),'rendered orders match HTTP')
}

async function download(p,kind) {
  const [file]=await Promise.all([p.waitForEvent('download'), find(p,'export-'+kind).click()])
  assert(file.suggestedFilename().endsWith('.'+kind))
  return fs.readFileSync(await file.path(),'utf8').replace(/^\uFEFF/,'')
}

async function tests(browser) {
  const views={}
  for (const kind of Object.keys(dims)) {
    const p = views[kind]=await open(browser,kind)
    await check('width.'+kind,async () => {
      const [w,h]=dims[kind]
      const box=await p.evaluate(()=>[innerWidth,innerHeight,document.documentElement.scrollWidth])
      // Mobile Chromium may shrink a wide page to fit. Also measure that defect
      // on an unscaled CSS viewport so it cannot appear to be a width pass.
      if (box[0]!==w || box[1]!==h) {
        const fixed=await open(browser,kind,true)
        const metrics=await fixed.evaluate(()=>({innerWidth,scrollWidth:document.documentElement.scrollWidth}))
        await screenshot(fixed,kind+'-fixed')
        await fixed.close()
        throw Error('Mobile layout viewport '+box[0]+'x'+box[1]+' instead of '+w+'x'+h+
          '. Fixed CSS viewport '+JSON.stringify(metrics))
      }
      assert(box[2]<=w,'scrollWidth '+box[2]+' > '+w)
      return {scrollWidth:box[2],viewport:[w,h]}
    })
    if (kind==='desktop') await find(p,'note').waitFor()
    await screenshot(p,kind)
  }

  await check('mobile.render',async () => {
    const timings=[]
    for (let n=0;n<3;n++) {
      const p=n===0 ? views.portrait : await open(browser,'portrait')
      await p.waitForFunction(()=>window.firstReady!==undefined)
      timings.push(Math.round(await p.evaluate(()=>window.firstReady)*10)/10)
      if (n) await p.close()
    }
    const median=[...timings].sort((a,b)=>a-b)[1]
    assert(median<300,'Navigation to actionable first order: '+timings+' ms')
    return {samples_ms:timings,median_ms:median}
  })

  const injected=[]
  for (let i=0;i<2;i++) {
    const token=random()
    injected.push(await apiCall('',{
      title:'临时复核 '+token+'｜高压侧隔离开关位置指示、机构箱封堵和相邻间隔标识联合巡检 '+random()+random()+random(),
      station:'岚湖'+token.slice(0,3)+'变电站',zone:'联络间隔'+token.slice(-3),
      status:'待处理',priority:'重要',region:'东区',assignee:'巡检'+i,due:'2026-12-29T15:30'
    }))
  }
  const sample=injected[1]
  for (const [kind,p] of Object.entries(views)) {
    p.responses=[]
    await p.reload({waitUntil:'domcontentloaded'})
    await rows(p).first().waitFor()
    await check('geometry.'+kind,async () => {
      for(const record of injected.slice().reverse()) await visibleOrder(p,record,kind==='desktop')
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Long title causes overflow')
      assert(await find(p,kind==='desktop'?'orders-table':'orders-card-list').isVisible())
      return {ids:injected.map(x=>x.id),titles:injected.map(x=>x.title)}
    })
    await p.evaluate(()=>scrollTo(0,0))
    if(kind==='portrait') await screenshot(p,'long-title')
  }

  await check('tablet.inspector', async () => {
    const p=views.tablet
    await sameRows(p,await compact(p).json())
    await row(p,sample.id).getByTestId('open').tap()
    const sheet=find(p,'detail-sheet')
    await sheet.waitFor()
    assert.equal(await find(sheet,'detail-code').innerText(),orderCode(sample.id))
    await geometry(find(sheet,'note'),true)
    await geometry(find(sheet,'close'),true)
    await screenshot(p,'tablet-detail')
    await find(sheet,'close').tap()
    assert(!await sheet.isVisible())
  })

  for (const kind of ['portrait','landscape']) {
    await check('touch.'+kind,async () => {
      const p=views[kind]
      for (const key of ['assign','escalate','archive','open'])
        await geometry(row(p,sample.id).getByTestId(key),true)
      await geometry(find(p,'search'),true)
      const drawer=await tapSheet(p)
      await screenshot(p,kind+'-filter')
      await find(drawer,'close').tap()
      assert(!await drawer.isVisible())
      if (kind==='landscape') {
        await row(p,sample.id).getByTestId('assign').tap()
        await p.getByRole('button',{name:'林舟',exact:true}).tap()
        await until(async()=> (await apiCall('/'+sample.id)).assignee==='林舟','touch assign persisted')
      }
    })
  }
  await check('touch.filter',async () => {
    const p=views.portrait
    await p.reload()
    await rows(p).first().waitFor()
    const drawer=await tapSheet(p)
    await find(drawer,'chip-status-已完成').tap()
    p.responses=[]
    await find(drawer,'apply').tap()
    await until(()=>p.responses.length>0,'filter HTTP')
    const res=compact(p,params=>params.get('status')==='已完成')
    const data=await res.json()
    await sameRows(p,data)
    assert(data.items.every(o=>o.status==='已完成'))
    assert((await rows(p).getByTestId('status').allInnerTexts()).every(x=>x==='已完成'))
    const query=new URL(res.url()).searchParams
    const full=await fetch(url+'?'+new URLSearchParams({status:'已完成',page_size:query.get('limit')}))
    const bytes=(await res.body()).length
    const original=(await full.arrayBuffer()).byteLength
    assert(bytes<original*0.65,'Compact response too large')
    const again=await tapSheet(p)
    await find(again,'reset').tap()
    p.responses=[]
    await find(again,'apply').tap()
    await until(()=>p.responses.length>0,'reset HTTP')
    await sameRows(p,await compact(p,q=>!q.get('status')).json())
    assert((await ids(p)).includes(sample.id))
    return {compact_bytes:bytes,full_bytes:original}
  })

  await check('touch.cursor',async () => {
    const p=views.portrait
    await p.reload()
    await rows(p).first().waitFor()
    const first=await compact(p).json()
    assert(first.next_cursor!=null)
    p.responses=[]
    await find(p,'next-page').tap()
    await until(()=>p.responses.length>0,'next page HTTP')
    const second=await compact(p,q=>q.get('cursor')===String(first.next_cursor)).json()
    await sameRows(p,second)
    assert(second.items.every(o=>!first.items.some(a=>a.id===o.id)))
    await find(p,'prev-page').tap()
    await sameRows(p,first)
  })

  const desk=views.desktop
  const fresh=async () => {
    await desk.setViewportSize({width:1440,height:900})
    await desk.reload()
    await rows(desk).first().waitFor()
  }
  await check('resize.state',async () => {
    await fresh()
    const token='交班未提交 '+random()
    const target=injected[0]
    await find(desk,'filter-status').selectOption('待处理')
    await find(desk,'filter-region').selectOption('东区')
    await sameRows(desk,await apiCall('?'+new URLSearchParams({status:'待处理',region:'东区'})))
    await row(desk,target.id).getByTestId('open').click()
    await until(async()=>await find(desk,'detail-code').innerText()===orderCode(target.id),'selected')
    await find(desk,'note').fill(token)
    await desk.setViewportSize({width:390,height:844})
    await find(desk,'orders-card-list').waitFor()
    await until(()=>desk.responses.some(r=>r.url().includes('view=compact')),'resize HTTP')
    const data=await compact(desk,q=>q.get('region')==='东区' && q.get('status')==='待处理').json()
    await sameRows(desk,data)
    const applied=await find(desk,'applied').innerText()
    assert(applied.includes('东区') && applied.includes('待处理'))
    assert.equal(await row(desk,target.id).getAttribute('aria-current'),'true')
    await row(desk,target.id).getByTestId('open').click()
    const note=find(desk,'note')
    assert.equal(await note.inputValue(),token)
    await note.fill(token+' + 现场')
    await desk.setViewportSize({width:1440,height:900})
    await find(desk,'orders-table').waitFor()
    assert.equal(await find(desk,'detail-code').innerText(),orderCode(target.id))
    assert.equal(await find(desk,'note').inputValue(),token+' + 现场')
    assert.equal(await find(desk,'filter-status').inputValue(),'待处理')
    assert.equal(await find(desk,'filter-region').inputValue(),'东区')
    assert.equal((await apiCall('/'+target.id)).note,'','Draft must stay unsaved')
  })

  await check('desktop.sort',async () => {
    await fresh()
    for (const key of ['due','title','priority']) {
      for (const direction of ['asc','desc']) {
        await find(desk,'sort-'+key).click()
        const expected=await apiCall('?sort='+key+'&direction='+direction)
        await sameRows(desk,expected)
        const keyFn=o=>key==='priority'?['常规','重要','紧急'].indexOf(o.priority):o[key]
        const list=expected.items.map(keyFn)
        assert(list.every((v,i)=>!i || (direction==='asc'?v>=list[i-1]:v<=list[i-1])))
      }
    }
  })
  for (const format of ['csv','json']) {
    await check('desktop.'+format,async () => {
      await fresh()
      await find(desk,'filter-region').selectOption('东区')
      const expected=await apiCall('?'+new URLSearchParams({region:'东区',page_size:100}))
      await sameRows(desk,{items:expected.items.slice(0,12)})
      const raw=await download(desk,format)
      if (format==='json') assert.deepEqual(JSON.parse(raw),expected.items)
      else {
        const lines=raw.trim().split(/\r?\n/)
        assert.equal(lines.length,expected.items.length+1)
        assert(lines[0].startsWith('id,title,station,zone'))
        expected.items.forEach((o,i)=>assert(lines[i+1].startsWith('"'+o.id+'","'+o.title+'",')))
      }
      return {rows:expected.items.length}
    })
  }

  await check('desktop.note',async () => {
    await fresh()
    const text='检修交接 '+random()
    await find(desk,'note').fill(text)
    await find(desk,'save-note').click()
    await until(async()=> (await apiCall('/'+sample.id)).note===text,'note persisted')
    await fresh()
    assert.equal(await find(desk,'note').inputValue(),text)
  })

  for (const [key,value] of [['status','已完成'],['assignee','方禾'],['archive',1]]) {
    await check('desktop.batch-'+key,async () => {
      await fresh()
      const before=await apiCall('/90')
      for (const item of injected) await row(desk,item.id).getByTestId('select').check()
      const action=find(desk,'batch-'+key)
      assert(await action.isVisible() && await action.isEnabled(),'Missing batch '+key)
      if (key==='archive') await action.click()
      else await action.selectOption(value)
      for (const item of injected) {
        await until(async()=> (await apiCall('/'+item.id))[key==='archive'?'archived':key]===value,'batch '+key)
        if (key==='archive') await row(desk,item.id).waitFor({state:'detached'})
        else await until(async()=> await row(desk,item.id).getByTestId(key).innerText()===value,'row '+key)
      }
      assert.deepEqual(await apiCall('/90'),before,'Unselected record changed')
    })
  }

  await check('mobile.offline-draft',async () => {
    const p=views.portrait
    await p.reload()
    await rows(p).first().waitFor()
    const draft='离线补录 '+random()
    await row(p,90).getByTestId('open').tap()
    const note=find(p,'note')
    await note.waitFor()
    await p.context().setOffline(true)
    try { await note.fill(draft); await find(p,'close').tap() }
    finally { await p.context().setOffline(false) }
    await p.reload()
    await row(p,90).getByTestId('open').tap()
    assert.equal(await find(p,'note').inputValue(),draft)
    assert.equal((await apiCall('/90')).note,'')
    assert.deepEqual(errors,[])
  })
}

;(async () => {
  const browser=await launch()
  try {
    await tests(browser)
    fs.writeFileSync(path.join(output,'browser.json'),JSON.stringify({
      engine:browser.version(),node:process.version,checks:results
    },null,2))
  } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=2})
