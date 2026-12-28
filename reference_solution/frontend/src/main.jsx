import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Header, Metrics, Icon, people, clear } from './ui'
import { query, details, update, download } from './api'
import './base.css'
import { Layout, useLayout } from './responsive'
import './responsive.css'

const storageKey = 'fieldpulse.drafts.v1'
function storedDrafts() {
  try { return JSON.parse(localStorage.getItem(storageKey)) || {} }
  catch { return {} }
}

function App() {
  const [filters, setFilters] = useState(clear)
  const [sort, setSort] = useState({sort:'id', direction:'desc'})
  const [page, setPage] = useState(0)
  const [result, setResult] = useState({items:[], total:0, counts:{}})
  const [active, setActive] = useState(null)
  const [order, setOrder] = useState(null)
  const [selected, setSelected] = useState([])
  const [drafts, setDrafts] = useState(storedDrafts)
  const [assigning, assign] = useState(null)
  const [revision, refresh] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sheet, setSheet] = useState(null)
  const layout = useLayout()
  const { compact } = layout
  const [cursors, setCursors] = useState([0])

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(drafts)) }
    catch { setError('本地存储不可用，草稿仅保留至本次页面关闭。') }
  }, [drafts])

  useEffect(() => {
    setPage(0)
    setCursors(previous => previous.length === 1 ? previous : [0])
    if (!compact) setSheet(null)
  }, [compact])

  useEffect(() => {
    const request = new AbortController()
    setBusy(true)
    const paging = compact ? {view:'compact', limit:8, cursor:cursors[page] ?? 0}
      : {page:page+1, page_size:12}
    query(filters, sort, paging, request.signal).then(data => {
      if (request.signal.aborted) return
      if (page > 0 && !data.items.length) {
        setPage(page-1)
        return
      }
      setResult(data)
      setActive(previous => previous ?? data.items[0]?.id ?? null)
      setBusy(false)
    }).catch(err => {
      if (!request.signal.aborted) { setError(err.message); setBusy(false) }
    })
    return () => request.abort()
  }, [filters, sort, page, revision, compact, cursors])

  useEffect(() => {
    if (!active) { setOrder(null); return }
    if (compact && sheet !== 'detail') return
    const request = new AbortController()
    details(active, request.signal).then(value => {
      if (!request.signal.aborted) setOrder(value)
    }).catch(err => { if (!request.signal.aborted) setError(err.message) })
    return () => request.abort()
  }, [active, revision, compact, sheet])

  function goto(index) {
    if (compact && index > page) setCursors([...cursors.slice(0,index),result.next_cursor])
    setPage(index)
    setSelected([])
  }

  function change(value) {
    setFilters(value)
    goto(0)
    setActive(null)
  }

  function reorder(key) {
    goto(0)
    setSort({sort:key, direction:sort.sort===key && sort.direction==='asc' ? 'desc' : 'asc'})
  }

  async function mutate(ids, fields) {
    try {
      await update(ids, fields)
      if (fields.note !== undefined) {
        setOrder(old => old?.id===ids[0] ? {...old,note:fields.note} : old)
        setDrafts(old => {
          const copy = {...old}
          if (copy[ids[0]]===fields.note) delete copy[ids[0]]
          return copy
        })
      } else {
        setSelected([])
        if (fields.archived && ids.includes(active)) {
          setActive(null)
          setSheet(null)
        }
      }
      refresh(n => n+1)
    } catch (err) { setError(err.message) }
  }

  const props = {
    result, filters, change, sort, reorder, selected, setSelected, active, page, goto, mutate,
    order: order?.id===active ? order : null,
    next: compact ? result.next_cursor != null : (page+1)*12 < result.total,
    inspect(id) { setActive(id); if (compact) setSheet('detail') },
    assign, drafts, edit(id,value) { setDrafts(old => ({...old, [id]:value})) },
    exportFile(fmt) { download(filters,sort,fmt).catch(err => setError(err.message)) }
  }

  return <>
    <Header/>
    <main aria-busy={busy}>
      {error && <div role="alert">{error}<button aria-label="关闭提示" onClick={() => setError('')}><Icon name="close"/></button></div>}
      <Metrics result={result}/>
      <Layout {...props} layout={layout} sheet={sheet} setSheet={setSheet}/>
    </main>
    {assigning && <dialog aria-label="指派负责人" className="assign" onCancel={() => assign(null)}
      ref={el => { if (el && !el.open) el.showModal() }}>
      <h2>指派负责人</h2>
      {people.map(person => <button key={person} onClick={() => {
        mutate([assigning.id], {assignee:person})
        assign(null)
      }}>{person}</button>)}
      <button onClick={() => assign(null)}>取消</button>
    </dialog>}
  </>
}

createRoot(document.getElementById('root')).render(<App/>)
