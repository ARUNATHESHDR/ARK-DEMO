import { useEffect, useRef, useState } from 'react'
import { Activity, AlertTriangle, Clock, RefreshCw, Users } from 'lucide-react'
import usePond from '../hooks/usePond.js'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export default function Observability() {
  const pond = useRef(null)
  usePond(pond)

  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [lastUpdated, setLastUpdated] = useState('')

  const fetchMetrics = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/observability/metrics`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      setData(json)
      setError('')
      setLastUpdated(new Date().toLocaleTimeString())
    } catch (err) {
      setError(err?.message || 'Could not reach observability endpoint')
    }
  }

  const resetMetrics = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/observability/reset`, { method: 'POST' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      setData(json)
      setError('')
      setLastUpdated(new Date().toLocaleTimeString())
    } catch (err) {
      setError(err?.message || 'Could not reset observability metrics')
    }
  }

  useEffect(() => {
    fetchMetrics()
    const id = setInterval(fetchMetrics, 2000)
    return () => clearInterval(id)
  }, [])

  const series = data?.series || []
  const maxReq = Math.max(...series.map((s) => s.requests), 1)

  return (
    <section className="pond pg" ref={pond}>
      <div className="pg-in" style={{ maxWidth: 'none', width: '100%' }}>
        <header className="pg-head">
          <div>
            <h1 className="px sm" style={{ color: '#111' }}>OBSERVABILITY</h1>
            <small style={{ color: '#666' }}>
              Live application traffic, errors, latency (Avg & P95), and active devices · Auto-refreshing every 2s
              {lastUpdated ? ` · Updated ${lastUpdated}` : ''}
            </small>
          </div>
          <button
            type="button"
            className="pbtn ghost"
            onClick={resetMetrics}
            style={{ fontSize: '12px', padding: '6px 12px' }}
          >
            <RefreshCw size={13} /> Reset
          </button>
        </header>

        {error && (
          <div className="ask" style={{ padding: '12px 16px', marginBottom: '14px', color: '#dc2626', fontSize: '13px' }}>
            {error}
          </div>
        )}

        <div className="pgrid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
          <div className="ask cx" style={{ padding: '16px' }}>
            <div className="between">
              <small style={{ color: '#666' }}>Request Traffic</small>
              <Activity size={15} />
            </div>
            <div style={{ fontSize: '28px', fontWeight: 700, marginTop: '8px' }}>
              {data?.rpm ?? 0} <span style={{ fontSize: '13px', fontWeight: 500, opacity: 0.7 }}>req/min</span>
            </div>
            <small style={{ color: '#888' }}>{data?.total_requests ?? 0} total recorded</small>
          </div>

          <div className="ask cx" style={{ padding: '16px' }}>
            <div className="between">
              <small style={{ color: '#666' }}>Error Monitoring</small>
              <AlertTriangle size={15} color={data?.failed_requests ? '#ef4444' : 'currentColor'} />
            </div>
            <div style={{ fontSize: '28px', fontWeight: 700, marginTop: '8px', color: data?.failed_requests ? '#ef4444' : 'inherit' }}>
              {data?.error_rate_percent ?? 0}%
            </div>
            <small style={{ color: '#888' }}>{data?.failed_requests ?? 0} failed requests (4xx/5xx)</small>
          </div>

          <div className="ask cx" style={{ padding: '16px' }}>
            <div className="between">
              <small style={{ color: '#666' }}>Latency (Avg / P95)</small>
              <Clock size={15} />
            </div>
            <div style={{ fontSize: '28px', fontWeight: 700, marginTop: '8px' }}>
              {data?.avg_latency_ms ?? 0} <span style={{ fontSize: '13px', fontWeight: 500, opacity: 0.7 }}>ms</span>
            </div>
            <small style={{ color: '#888' }}>P95: {data?.p95_latency_ms ?? 0} ms</small>
          </div>

          <div className="ask cx" style={{ padding: '16px' }}>
            <div className="between">
              <small style={{ color: '#666' }}>Active Users / Devices</small>
              <Users size={15} />
            </div>
            <div style={{ fontSize: '28px', fontWeight: 700, marginTop: '8px' }}>
              {data?.active_devices ?? 0}
            </div>
            <small style={{ color: '#888' }}>Unique clients in last 5 min</small>
          </div>

          <div className="ask cx" style={{ padding: '16px', gridColumn: '1 / -1' }}>
            <div className="between" style={{ marginBottom: '12px' }}>
              <b>Live Request Traffic (Last 5 Minutes · 30s Buckets)</b>
              <div style={{ display: 'flex', gap: '14px', fontSize: '12px' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <i style={{ width: 10, height: 10, borderRadius: 2, background: '#3b82f6', display: 'inline-block' }} />
                  Requests
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <i style={{ width: 10, height: 10, borderRadius: 2, background: '#ef4444', display: 'inline-block' }} />
                  Errors
                </span>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 1fr)', gap: '8px', alignItems: 'end', height: '140px', paddingTop: '10px' }}>
              {series.map((b, idx) => {
                const h = Math.max(4, Math.round((b.requests / maxReq) * 100))
                const errH = b.errors > 0 ? Math.max(4, Math.round((b.errors / maxReq) * 100)) : 0
                return (
                  <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end', gap: '4px' }}>
                    <small style={{ fontSize: '10px', opacity: 0.7 }}>{b.requests}</small>
                    <div style={{ width: '100%', maxWidth: '36px', height: `${h}%`, background: '#3b82f6', borderRadius: '4px 4px 0 0', position: 'relative', overflow: 'hidden' }}>
                      {errH > 0 && (
                        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: `${Math.min(100, Math.round((errH / h) * 100))}%`, background: '#ef4444' }} />
                      )}
                    </div>
                    <small style={{ fontSize: '10px', opacity: 0.65 }}>{b.label}</small>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="ask cx" style={{ padding: '16px', gridColumn: '1 / -1' }}>
            <b style={{ display: 'block', marginBottom: '10px' }}>Live Request Activity Log</b>
            {!data?.recent_logs?.length ? (
              <small style={{ color: '#888' }}>No requests recorded yet. Interact with any feature in ARK to see live logs.</small>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(128,128,128,0.2)', opacity: 0.7 }}>
                      <th style={{ padding: '6px 8px' }}>Time</th>
                      <th style={{ padding: '6px 8px' }}>Method</th>
                      <th style={{ padding: '6px 8px' }}>Path</th>
                      <th style={{ padding: '6px 8px' }}>Status</th>
                      <th style={{ padding: '6px 8px' }}>Latency</th>
                      <th style={{ padding: '6px 8px' }}>Device</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recent_logs.map((log, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid rgba(128,128,128,0.1)' }}>
                        <td style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>{new Date(log.timestamp).toLocaleTimeString()}</td>
                        <td style={{ padding: '6px 8px', fontWeight: 600 }}>{log.method}</td>
                        <td style={{ padding: '6px 8px' }}>{log.path}</td>
                        <td style={{ padding: '6px 8px', fontWeight: 600, color: log.is_error ? '#ef4444' : '#22c55e' }}>{log.status_code}</td>
                        <td style={{ padding: '6px 8px' }}>{log.latency_ms} ms</td>
                        <td style={{ padding: '6px 8px', opacity: 0.7 }}>{log.device_id}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
