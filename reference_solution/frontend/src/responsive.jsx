import React, { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Actions, Badge, Desktop, Icon, Inspector, Pager, Search, choices, clear, code, when } from './ui'

const adaptive = new URLSearchParams(location.search).get('layout') === 'adaptive'

// A. CSS owns layout. Observe the CSS data policy solely to choose the REST projection.
function cssPolicy() {
  return getComputedStyle(document.documentElement).getPropertyValue('--compact').trim() === '1'
}
function observePolicy(notify) {
  const observer = new ResizeObserver(notify)
  observer.observe(document.documentElement)
  return () => observer.disconnect()
}

// B. Subscribe to viewport transitions and mount exactly one view tree.
const narrow = adaptive && matchMedia('(max-width:1023px)')
const phone = adaptive && matchMedia('(max-width:767px), (orientation:landscape) and (max-height:500px)')
function subscribe(notify) {
  const queries = [narrow,phone]
  queries.forEach(media => media.addEventListener('change',notify))
  return () => queries.forEach(media => media.removeEventListener('change',notify))
}
function breakpoint() {
  return !narrow.matches ? 'wide' : phone.matches ? 'phone' : 'tablet'
}

export function useLayout() {
  const value = useSyncExternalStore(adaptive ? subscribe : observePolicy, adaptive ? breakpoint : cssPolicy)
  return adaptive ? {mode:value, compact:value!=='wide'} : {mode:'css', compact:value}
}

function Sheet({ label, test, close, children }) {
  const ref = useRef()
  useLayoutEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  const dialog = <dialog ref={ref} data-testid={test} aria-label={label} className="sheet"
    onCancel={close} onClick={e => { if (e.target===ref.current) close() }}>
    <section>
      <div className="sheet-head"><h2>{label}</h2>
        <button aria-label="关闭" data-testid="close" onClick={close}><Icon name="close" size={22}/></button>
      </div>
      {children}
    </section>
  </dialog>
  return adaptive ? createPortal(dialog, document.body) : dialog
}

function FilterSheet({ filters, change, close }) {
  const [pending, setPending] = useState(filters)
  return <Sheet label="筛选工单" test="mobile-filter-drawer" close={close}>
    <div className="options">
      {Object.entries(choices).map(([key,[label,...values]]) => <fieldset key={key}>
        <legend>{label}</legend>
        {['',...values].map(value => <button key={value} aria-pressed={value===pending[key]}
          data-testid={'chip-'+key+'-'+(value || 'all')}
          onClick={() => setPending({...pending,[key]:value})}>{value || '全部'}</button>)}
      </fieldset>)}
    </div>
    <div className="confirm">
      <button data-testid="reset" onClick={() => setPending(clear)}>重置</button>
      <button data-testid="apply" className="primary" onClick={() => {change(pending); close()}}>应用筛选</button>
    </div>
  </Sheet>
}

function Stream(props) {
  const { filters, change, result, inspect, setSheet, active, drafts } = props
  const tokens = Object.values(filters).filter(Boolean)
  return <section className="stream">
    <div className="mobile-tools">
      <Search value={filters.q} onChange={q => change({...filters,q})}/>
      <button data-testid="filters" className="primary" onClick={() => setSheet('filter')}>
        <Icon name="filter" size={19}/>筛选{tokens.length ? ' '+tokens.length : ''}</button>
    </div>
    {tokens.length>0 && <div className="applied" data-testid="applied">{tokens.join(' · ')}
      <button onClick={() => change(clear)}>清除</button></div>}
    {active && !result.items.some(o => o.id===active) &&
      <button className="resume" onClick={() => inspect(active)}>查看已选工单 {code(active)}</button>}
    <div data-testid="orders-card-list" className="cards">
      {result.items.map(order => <article data-order={order.id} key={order.id} aria-current={active===order.id}
        className={active===order.id ? 'active':''}>
        <div className="card-head"><small data-testid="code">{code(order.id)}</small>
          {drafts[order.id]!==undefined && <em>草稿</em>}
          <Badge order={order} field="priority"/><Badge order={order} field="status"/></div>
        <h3 data-testid="title">{order.title}</h3>
        <div className="place"><Icon name="locate"/><span data-testid="station">{order.station}</span>
          <span data-testid="zone">{order.zone}</span></div>
        <div className="place"><Icon name="person"/><span data-testid="assignee">{order.assignee}</span>
          <time>{when(order.due)} 截止</time></div>
        <div className="quick"><Actions {...props} order={order} labels/>
          <button className="inspect" data-testid="open" onClick={() => inspect(order.id)}>详情<Icon name="right" size={15}/></button>
        </div>
      </article>)}
    </div>
    <Pager {...props}/>
  </section>
}

export function Layout({ layout, sheet, setSheet, ...props }) {
  const close = () => setSheet(null)
  return <div data-mode={layout.mode}>
    {(!adaptive || !layout.compact) && <div className="workspace">
      <Desktop {...props}/><Inspector {...props}/>
    </div>}
    {(!adaptive || layout.compact) && <Stream {...props} setSheet={setSheet}/>}
    {layout.compact && sheet==='filter' && <FilterSheet {...props} close={close}/>}
    {layout.compact && sheet==='detail' && <Sheet label="工单详情" test="detail-sheet" close={close}>
      <Inspector {...props}/>
    </Sheet>}
  </div>
}
