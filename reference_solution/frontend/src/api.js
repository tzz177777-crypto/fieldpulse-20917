const api = 'http://' + location.hostname + ':' + (import.meta.env.VITE_API_PORT || 8000) + '/api/work-orders'

async function call(path, options) {
  const response = await fetch(api + path, options)
  if (!response.ok) throw Error('工单请求失败（' + response.status + '）')
  return response.json()
}

export function query(filters, sort, paging, signal) {
  const params = new URLSearchParams({ ...sort, ...paging })
  for (const [name, value] of Object.entries(filters)) if (value) params.set(name, value)
  return call('?' + params, { signal })
}

export const details = (id, signal) => call('/' + id, { signal })
export const update = (ids, fields) => call('', {
  method: 'PATCH', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ids, ...fields })
})

function cell(value) {
  const text = String(value ?? '')
  const safe = /^[=+@\-\t\r]/.test(text) ? "'" + text : text
  return '"' + safe.replaceAll('"', '""') + '"'
}

export async function download(filters, sort, format) {
  const rows = []
  let page = 1
  while (true) {
    const result = await query(filters, sort, { page: page++, page_size: 100 })
    rows.push(...result.items)
    if (rows.length >= result.total || !result.items.length) break
  }
  const columns = ['id','title','station','zone','region','priority','status','assignee','due','note']
  const data = format === 'json' ? JSON.stringify(rows, null, 2)
    : '\uFEFF' + [columns.join(','), ...rows.map(row => columns.map(key => cell(row[key])).join(','))].join('\r\n')
  const anchor = document.createElement('a')
  anchor.href = URL.createObjectURL(new Blob([data], { type: format === 'json' ? 'application/json' : 'text/csv;charset=utf-8' }))
  anchor.download = 'fieldpulse.' + format
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(anchor.href), 5000)
}
