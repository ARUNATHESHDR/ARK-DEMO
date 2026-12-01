import { useEffect, useRef, useState } from 'react'
import { Trash2, Calendar, Building, Download } from 'lucide-react'
import usePond from '../hooks/usePond.js'
import { fetchInterviewHistory, fetchInterviewDetail, deleteInterview } from '../api.js'

const TYPE = { coding: 'Coding', design: 'Design', behavioral: 'Behavioral' }
const barColor = (sc) => (sc >= 8 ? '#6aaa3a' : sc >= 6 ? '#e0a43a' : '#d9573a')

export default function InterviewHistory() {
  const pond = useRef(null)
  usePond(pond)

  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selId, setSelId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchInterviewHistory()
      setHistory(data || [])
      // Wait for user click to open popup
    } catch (err) {
      console.error('Failed to load interview history:', err)
      setError('Could not load interview history. Make sure the backend is running on port 8000.')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  useEffect(() => {
    if (selId == null) {
      setDetail(null)
      return
    }
    let alive = true
    setDetailLoading(true)
    fetchInterviewDetail(selId)
      .then((d) => alive && setDetail(d))
      .catch(() => alive && setDetail(null))
      .finally(() => alive && setDetailLoading(false))
    return () => {
      alive = false
    }
  }, [selId])

  const remove = async (id, e) => {
    e.stopPropagation()
    if (!window.confirm('Delete this interview from the database?')) return
    try {
      await deleteInterview(id)
      const rest = history.filter((h) => h.id !== id)
      setHistory(rest)
      if (selId === id) setSelId(rest.length ? rest[0].id : null)
    } catch (err) {
      console.error('Delete error:', err)
    }
  }

  const download = (d) => {
    const rep = d.final_report
    const lines = [
      `# ${d.company} ${TYPE[d.round_type] || d.round_type} interview (#${d.id})`,
      `Role: ${d.aimed_role} · ${new Date(d.created_at).toLocaleString()}`,
      rep ? `Overall: ${rep.overall_score}/10 · ${rep.verdict}\n\n${rep.summary}` : 'Unfinished interview',
      '',
      ...d.turns.flatMap((t, i) => [
        `## Q${i + 1}. ${t.question}`,
        `**Your answer:** ${t.answer}`,
        `**Score:** ${t.score ?? 'n/a'}/10${t.feedback ? ' · ' + t.feedback : ''}`,
        '',
      ]),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `Interview_${d.company.replace(/\s+/g, '_')}_#${d.id}.md`
    a.click()
  }

  const rep = detail?.final_report

  return (
    <section className="pond pg fixed-pg" ref={pond}>
      <div className="pg-in fixed">
        <header className="pg-head">
          <h1 className="px sm" style={{ color: '#111' }}>INTERVIEW HISTORY</h1>
          <span className="mcp-badge">
            <i /> Database Tracked · SQLite Table <code>interview_sessions</code>
          </span>
        </header>

        <div className="split-view">
          <aside className="split-list">
            <div className="ask cx" style={{ padding: '16px' }}>
              <div className="between" style={{ marginBottom: '10px' }}>
                <b>Saved Interviews</b>
                <span className="chip soft">{history.length} saved</span>
              </div>

              {loading ? (
                <div style={{ color: '#666', fontSize: '12px', padding: '10px' }}>Loading from database...</div>
              ) : error ? (
                <div style={{ color: '#d9573a', fontSize: '12px', padding: '10px' }}>
                  {error} <button className="pbtn" onClick={load}>Retry</button>
                </div>
              ) : history.length === 0 ? (
                <div style={{ color: '#888', fontSize: '12px', padding: '16px 0', textAlign: 'center' }}>
                  No interviews saved yet. Answer at least one question in <b>Mock interview</b> and it will appear here.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {history.map((h) => {
                    const on = selId === h.id
                    return (
                      <div
                        key={h.id}
                        onClick={() => setSelId(h.id)}
                        className={`vault-item ${on ? 'on' : ''}`}
                      >
                        <div className="between">
                          <b style={{ color: '#111', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <Building size={12} /> {h.company}
                          </b>
                          <button
                            className="pbtn ghost"
                            onClick={(e) => remove(h.id, e)}
                            title="Delete interview"
                            style={{ padding: '2px 5px', color: '#999' }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                        <small style={{ color: '#555' }}>{TYPE[h.round_type] || h.round_type} · {h.aimed_role}</small>
                        <div className="between" style={{ marginTop: '4px' }}>
                          <small style={{ color: '#888', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <Calendar size={11} /> {new Date(h.created_at).toLocaleDateString()}
                          </small>
                          <span className="chip soft" style={{ fontSize: '10px' }}>
                            {h.finished && h.score != null ? `${h.score}/10 · ${h.verdict}` : `${h.answered}/${h.total_questions} unfinished`}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </aside>

          <section
            style={{
              display: detail || detailLoading ? 'flex' : 'none',
              position: 'fixed',
              inset: 0,
              zIndex: 1000,
              background: 'rgba(0,0,0,0.55)',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
              margin: 0,
              maxWidth: 'none',
              borderRadius: 0,
            }}
            onClick={() => { setSelId(null); setDetail(null) }}
          >
            {detailLoading ? (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{ background: '#fff', color: '#111', borderRadius: '14px', padding: '24px 32px' }}
              >
                Loading interview...
              </div>
            ) : detail ? (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  background: '#fff',
                  color: '#111',
                  borderRadius: '14px',
                  width: '100%',
                  maxWidth: '780px',
                  maxHeight: '85vh',
                  overflowY: 'auto',
                  overflowX: 'hidden',
                  overflowWrap: 'anywhere',
                  padding: '22px',
                  boxShadow: '0 20px 50px rgba(0,0,0,0.28)',
                }}
              >
                <header className="between split-detail-hd">
                  <div>
                    <h2 style={{ fontSize: '18px', color: '#111', margin: 0 }}>
                      {detail.company} · {TYPE[detail.round_type] || detail.round_type} round
                    </h2>
                    <small style={{ color: '#666' }}>
                      {detail.aimed_role} · {new Date(detail.created_at).toLocaleString()}
                    </small>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <button className="pbtn dark" onClick={() => download(detail)}>
                      <Download size={14} /> Download (.md)
                    </button>
                    <button className="pbtn ghost" onClick={() => { setSelId(null); setDetail(null) }}>
                      Close
                    </button>
                  </div>
                </header>

                <div className="split-detail-body">
                  {rep ? (
                    <div className="rep" style={{ marginBottom: '16px' }}>
                      <b>Report · {rep.overall_score}/10 · {rep.verdict}</b>
                      {(rep.metrics || []).map(([n, sc]) => (
                        <div className="rrow" key={n}>
                          <span>{n}</span>
                          <div className="bar"><i style={{ width: sc * 10 + '%', background: barColor(sc) }} /></div>
                          <b>{sc}/10</b>
                        </div>
                      ))}
                      <p style={{ marginTop: '8px', fontSize: '13px', lineHeight: '1.5' }}>{rep.summary}</p>
                      {rep.strengths?.length > 0 && (
                        <div>
                          <b>Strengths</b>
                          {rep.strengths.map((t) => (
                            <small key={t} style={{ display: 'block' }}>+ {t}</small>
                          ))}
                        </div>
                      )}
                      {rep.improvements?.length > 0 && (
                        <div style={{ marginTop: 8 }}>
                          <b>What to improve</b>
                          {rep.improvements.map((x) => (
                            <small key={x.area} style={{ display: 'block', marginTop: 6 }}>
                              <b>{x.area}.</b> {x.why} Practise: {x.practise}
                            </small>
                          ))}
                          <a className="pbtn" href="#courses" style={{ display: 'inline-block', marginTop: 8 }}>
                            Find courses for these gaps
                          </a>
                        </div>
                      )}
                    </div>
                  ) : (
                    <small style={{ color: '#888', marginBottom: '12px', display: 'block' }}>
                      This interview was not finished, so there is no final report. {detail.answered}/{detail.total_questions} questions answered.
                    </small>
                  )}

                  <h4 style={{ margin: '8px 0 6px', color: '#111' }}>Questions and answers</h4>
                  {detail.turns.map((t, i) => (
                    <div key={i} className="turn-card">
                      <b style={{ fontSize: '13px', color: '#111' }}>Q{i + 1}. {t.question}</b>
                      <p style={{ whiteSpace: 'pre-wrap', fontSize: '13px', lineHeight: '1.5', color: '#222', margin: '8px 0' }}>
                        {t.answer}
                      </p>
                      <small style={{ color: t.score != null ? barColor(t.score) : '#888' }}>
                        {t.score != null ? `${t.score}/10` : 'Not scored'}{t.topic ? ` · ${t.topic}` : ''}
                      </small>
                      {t.feedback && <small style={{ display: 'block', marginTop: 4, color: '#555' }}>{t.feedback}</small>}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </section>
  )
}
