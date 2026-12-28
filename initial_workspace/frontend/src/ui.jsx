import React from 'react'

export const states = ['待处理', '进行中', '已完成']
export const people = ['陈一', '苏遥', '林舟', '周宁', '方禾']
export const choices = {
  status: ['状态', ...states],
  priority: ['优先级', '紧急', '重要', '常规'],
  region: ['区域', '东区', '南区', '西区', '北区']
}
export const clear = { q: '', status: '', priority: '', region: '' }
export const code = id => 'FP-' + String(id).padStart(4, '0')
export const when = due => due.slice(5).replace('T',' ')

const paths = {
  pulse: 'M1 13H7L10 4L14 20L17 10L19 13H23',
  list: 'M8 5H20V21H4V5H8 M9 3H15V7H9Z M8 12H16 M8 16H13',
  waiting: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12 M12 7V12L16 14',
  doing: 'M21 12A9 9 0 1 1 12 3 M12 3V12H21',
  done: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12 M8 12L11 15L16 9',
  locate: 'M12 22C9 18 4 14 4 10A8 8 0 1 1 20 10C20 14 15 19 12 22Z M15 10A3 3 0 1 1 9 10A3 3 0 1 1 15 10',
  person: 'M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7 M4 21A8 7 0 0 1 20 21',
  assign: 'M12 7A4 4 0 1 1 4 7A4 4 0 1 1 12 7 M2 20A6 6 0 0 1 14 20 M18 8V16 M14 12H22',
  escalate: 'M5 13L12 6L19 13 M5 19L12 12L19 19',
  archive: 'M3 4H21V9H3Z M5 9V20H19V9 M10 13H14',
  sort: 'M8 20V4L4 8 M16 4V20L20 16',
  search: 'M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10 M15 15L21 21',
  filter: 'M3 7H8 M12 7H21 M3 17H13 M17 17H21 M8 5H12V9H8Z M13 15H17V19H13Z',
  down: 'M12 3V15L7 10 M12 15L17 10 M4 15V20H20V15',
  close: 'M5 5L19 19 M19 5L5 19',
  right: 'M9 5L16 12L9 19',
  left: 'M15 5L8 12L15 19',
  note: 'M4 3H15L20 8V21H4Z M14 3V9H20 M8 13H16 M8 17H13'
}
export function Icon({ name, size = 17 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]}/>
  </svg>
}

export function Header() {
  return <header><div className="brand"><span><Icon name="pulse" size={26}/></span>FieldPulse</div>
    <strong>巡检工单协同台</strong><div className="shift"><i/> 值班中 <b>陈</b></div></header>
}

export function Metrics({ result }) {
  const values = [result.total, ...states.map(s => result.counts[s] || 0)]
  return <section className="metrics" aria-label="当前筛选统计">
    {['工单总数',...states].map((label,i) =>
      <div key={label} className={'metric m'+i}>
        <span className="symbol"><Icon name={['list','waiting','doing','done'][i]} size={22}/></span>
        <div><span>{label}</span><strong>{values[i]}</strong></div>
        <div className="ratio" aria-hidden="true"><span style={{width:(values[i]/(result.total || 1)*100)+'%'}}/></div>
      </div>)}
  </section>
}

export function Badge({ order, field }) {
  return <span data-testid={field} className={'badge ' + order[field]}>{order[field]}</span>
}

export function Search({ value, onChange }) {
  return <label className="search"><Icon name="search"/>
    <input type="search" data-testid="search" value={value} aria-label="搜索工单"
      placeholder="搜索工单号、标题、站点" onChange={e => onChange(e.target.value)}/></label>
}

function Filters({ filters, change }) {
  return <div className="filters bar">
    <Search value={filters.q} onChange={q => change({...filters,q})}/>
    {Object.entries(choices).map(([key,[label,...values]]) =>
      <select key={key} data-testid={'filter-'+key} value={filters[key]} aria-label={label}
        onChange={e => change({...filters,[key]:e.target.value})}>
        <option value="">全部{label}</option>
        {values.map(value => <option key={value}>{value}</option>)}
      </select>)}
    <button onClick={() => change(clear)}>重置</button>
  </div>
}

function Batch({ selected, mutate, exportFile }) {
  const count = selected.length
  return <div className="batch bar">
    <span>已选 <b>{count}</b> 项</span>
    {[['status','修改状态',states],['assignee','批量指派',people]].map(([key,label,values]) =>
      <select data-testid={'batch-'+key} key={key} aria-label={label} disabled={!count}
        value="" onChange={e => mutate(selected, {[key]:e.target.value})}>
        <option disabled value="">{label}</option>
        {values.map(v => <option key={v}>{v}</option>)}
      </select>)}
    <button data-testid="batch-archive" disabled={!count}
      onClick={() => mutate(selected, {archived:true})}><Icon name="archive"/>批量归档</button>
    <div className="exports">
      {['csv','json'].map(fmt => <button key={fmt} data-testid={'export-'+fmt}
        onClick={() => exportFile(fmt)}><Icon name="down"/>{fmt.toUpperCase()}</button>)}
    </div>
  </div>
}

export function Actions({ order, mutate, assign, labels=false }) {
  const run = kind => {
    if (kind === 'assign') return assign(order)
    mutate([order.id], kind === 'archive' ? {archived:true} : {priority:'紧急'})
  }
  return <div className="actions">
    {[['assign','指派'],['escalate','升级'],['archive','归档']].map(([key,label]) =>
      <button key={key} data-testid={key} title={label} aria-label={label}
        onClick={() => run(key)}><Icon name={key} size={16}/>{labels && label}</button>)}
  </div>
}

const columns = [['title','工单 / 标题'],['station','站点 / 分区'],['priority','优先级'],
  ['status','状态'],['assignee','负责人'],['due','截止时间']]

export function Desktop(props) {
  const { result, active, inspect, selected, setSelected, sort, reorder } = props
  const all = result.items.length && selected.length === result.items.length
  return <section className="ledger">
    <Filters {...props}/><Batch {...props}/>
    <table data-testid="orders-table">
      <thead><tr><th><input type="checkbox" aria-label="全选本页" checked={!!all}
        onChange={() => setSelected(all ? [] : result.items.map(o => o.id))}/></th>
        {columns.map(([key,label]) => <th key={key}
          aria-sort={sort.sort===key ? (sort.direction==='asc'?'ascending':'descending'):'none'}>
          <button data-testid={'sort-'+key} onClick={() => reorder(key)}>{label}
            {sort.sort===key ? (sort.direction==='asc'?'↑':'↓') : <Icon name="sort" size={12}/>}</button>
        </th>)}<th>快捷操作</th></tr></thead>
      <tbody>{result.items.map(order => {
        const { id } = order
        const picked = selected.includes(id)
        return <tr key={id} data-order={id} className={active===id ? 'active':''}>
          <td><input type="checkbox" data-testid="select" aria-label={'选择 '+code(id)} checked={picked}
            onChange={() => setSelected(picked ? selected.filter(x => x!==id) : [...selected,id])}/></td>
          <td><button data-testid="open" className="title" onClick={() => inspect(id)}>
            <small data-testid="code">{code(id)}</small><span data-testid="title">{order.title}</span></button></td>
          <td><span data-testid="station">{order.station}</span><small data-testid="zone">{order.zone}</small></td>
          <td><Badge order={order} field="priority"/></td>
          <td><Badge order={order} field="status"/></td>
          <td data-testid="assignee">{order.assignee}</td>
          <td><time>{when(order.due)}</time></td>
          <td><Actions {...props} order={order}/></td>
        </tr>
      })}</tbody>
    </table>
    <Pager {...props}/>
  </section>
}

export function Pager({ result, page, next, goto }) {
  return <>{!result.items.length && <p className="empty">没有匹配工单，请调整筛选条件。</p>}
    <footer><span>共 {result.total} 项</span>
      <button data-testid="prev-page" aria-label="上一页" disabled={page===0} onClick={() => goto(page-1)}><Icon name="left"/></button>
      <b>第 {page+1} 页</b>
      <button data-testid="next-page" aria-label="下一页" disabled={!next} onClick={() => goto(page+1)}><Icon name="right"/></button>
    </footer></>
}

export function Inspector({ order, drafts, edit, mutate }) {
  return <aside className="inspector" data-testid="detail-panel">
    <h2><Icon name="note" size={20}/>工单详情</h2>
    {!order ? <p>选择工单查看详情</p> : <>
      <div className="summary"><small data-testid="detail-code">{code(order.id)}</small>
        <h3>{order.title}</h3>
        <div className="tags"><Badge order={order} field="priority"/><Badge order={order} field="status"/></div></div>
      <dl>{[['巡检站点',order.station+' · '+order.zone],['设备',order.asset],
            ['负责人',order.assignee],['截止时间',order.due.replace('T',' ')]].map(([label,value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <h4>巡检要求</h4><p>{order.description}</p>
      <label className="notes">现场备注
        <textarea data-testid="note" maxLength={2000} placeholder="填写巡检发现或交接事项…"
          value={drafts[order.id] ?? order.note} onChange={e => edit(order.id,e.target.value)}/></label>
      <div className="save"><span>{drafts[order.id] !== undefined ? '未提交草稿' : '已同步'}</span>
        <button className="primary" data-testid="save-note" disabled={drafts[order.id] === undefined}
          onClick={() => mutate([order.id],{note:drafts[order.id]})}>保存备注</button></div>
    </>}
  </aside>
}
