import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, Volume2, VolumeX, Mic, Send, RefreshCw } from 'lucide-react'
import Orb from '../components/Orb.jsx'
import usePond from '../hooks/usePond.js'
import useSpeech from '../hooks/useSpeech.js'
import useListen from '../hooks/useListen.js'
import { startInterview, answerInterview, fetchCompanies } from '../api.js'

const TYPE = { coding: 'Coding', design: 'Design', behavioral: 'Behavioral' }
const clock = (s) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
// api.js throws "API Error 502: {"detail":"..."}": pull out the readable message
const detailOf = (err) => {
  try {
    const j = JSON.parse(String(err.message).replace(/^API Error \d+: /, ''))
    return typeof j.detail === 'string' ? j.detail : null
  } catch { return null }
}
const SEED_KEY = 'ark_interview_seed'
// Reads the role/company/resume saved by the Resume Tailoring page (if any)
const readSeed = () => {
  try {
    const s = JSON.parse(localStorage.getItem(SEED_KEY) || 'null')
    if (!s || typeof s !== 'object') return {}
    if (s.at && Date.now() - s.at > 6 * 60 * 60 * 1000) return {} // ignore anything older than 6 hours
    return {
      role: String(s.role || '').slice(0, 100),
      company: String(s.company || '').slice(0, 100),
      resume: String(s.resume || '').slice(0, 6000),
    }
  } catch { return {} }
}

export default function Interview() {
  const pond = useRef(null), end = useRef(null), sid = useRef(0)
  usePond(pond)
  const seedRef = useRef(null)
if (seedRef.current === null) seedRef.current = readSeed()
const seed = seedRef.current
  const { speaking, muted, setMuted, speak, stop, getLevel } = useSpeech()
  const { supported, listening, interim, start, stop: stopListen, abort } = useListen({
    onResult: (t) => (t ? submitAnswer(t) : setMsgs((m) => [...m, { fb: true, content: "I didn't catch that. Tap the orb and try again, or type your answer." }])),
    onError: (code) => setMsgs((m) => [...m, { fb: true, content: code === 'not-allowed' || code === 'service-not-allowed'
      ? 'Microphone access is blocked. Allow it in the browser address bar, or type your answer.'
      : 'Voice input failed. Type your answer instead.' }]),
  })

  const [companyProfiles, setCompanyProfiles] = useState({})
const [co, setCo] = useState(seed.company || 'Google')
  const [roundType, setRoundType] = useState('coding')
  const [role, setRole] = useState(seed.role || 'Software Engineer')
  const [sessionId, setSessionId] = useState(null)

  const [msgs, setMsgs] = useState([])
  const [qi, setQi] = useState(0)
  const [totalQ, setTotalQ] = useState(3)
  const [busy, setBusy] = useState(false)
  const [thinking, setThinking] = useState(false)
  const [sec, setSec] = useState(0)
  const [v, setV] = useState('')
  const [find, setFind] = useState('')
  const [done, setDone] = useState(false)
  const [finalReport, setFinalReport] = useState(null)
  const [companiesErr, setCompaniesErr] = useState('')
  const [resumeDraft, setResumeDraft] = useState(seed.resume || '')
  const resume = useRef(seed.resume || '') // resume text sent when a session starts

  const loadCompanies = () => {
    setCompaniesErr('')
    fetchCompanies().then(setCompanyProfiles).catch((err) => {
      console.error(err)
      setCompaniesErr('Could not load the company list from the interview server.')
    })
  }
  useEffect(() => { loadCompanies() }, [])
  useEffect(() => { try { localStorage.removeItem(SEED_KEY) } catch { /* ignore */ } }, [])

  const companies = Object.keys(companyProfiles)
  const companyData = companyProfiles[co] || {
    tip: 'Think out loud, state time and space complexity, and discuss trade-offs proactively.',
    rounds: [{ name: 'Technical Coding', type: 'coding', mins: 45, focus: 'Algorithms and Data Structures' }],
  }

  const matches = companies.filter((c) => c.toLowerCase().includes(find.trim().toLowerCase()))

  useEffect(() => {
    const t = setInterval(() => setSec((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [msgs, thinking, listening])

  // Initialize or start an AI interview session
  const beginSession = async (targetCo = co, targetRound = roundType) => {
    const sess = ++sid.current // replies from sessions that were replaced in the meantime are ignored
    stop()
    abort()
    setMsgs([])
    setQi(0)
    setSec(0)
    setSessionId(null)
    setBusy(true)
    setThinking(true)
    setDone(false)
    setFinalReport(null)

    try {
      const res = await startInterview({
        aimed_role: role,
        company: targetCo,
        round_type: targetRound,
        with_voice: !muted,
        resume_text: resume.current || null,
      })
      if (sid.current !== sess) return
      setSessionId(res.session_id)
      setTotalQ(res.total_questions || 3)
      setQi(res.question_index)

      const first = [
        {
          tool: true,
          server: 'ARK Live Interviewer Agent',
          call: `start_session(company="${targetCo}", role="${role}", round="${targetRound}")`,
          out: `Session #${res.session_id} started${resume.current ? ' with your resume' : ''}`,
        },
        { role: 'interviewer', content: res.interviewer_message },
      ]
      if (res.degraded && res.notice) first.push({ fb: true, content: res.notice })
      setMsgs(first)

      // Speak using base64 audio (ElevenLabs) or the browser voice
      if (!muted) {
        if (res.audio_base64) {
          const snd = new Audio(`data:audio/mp3;base64,${res.audio_base64}`)
          snd.play()
        } else {
          speak(res.interviewer_message)
        }
      }
    } catch (err) {
      if (sid.current !== sess) return
      console.error('Failed to start interview:', err)
      setMsgs([{ fb: true, content: detailOf(err) || 'Could not start the interview. Make sure the backend is running on port 8000, then pick the company again.' }])
    } finally {
      if (sid.current === sess) {
        setBusy(false)
        setThinking(false)
      }
    }
  }

  // Start a session whenever the company or round changes. It no longer waits for the company list,
  // so a custom company works and a stopped server shows a clear error instead of a blank screen.
  useEffect(() => {
    beginSession(co, roundType)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [co, roundType])

  const applyBackground = () => {
    resume.current = resumeDraft.trim().slice(0, 6000)
    beginSession(co, roundType)
  }

  const submitAnswer = async (text) => {
    if (busy || done || !text.trim() || !sessionId) return
    stop()
    setBusy(true)
    setThinking(true)
    setV('')

    setMsgs((m) => [...m, { me: true, content: text }])

    try {
      const res = await answerInterview({
        session_id: sessionId,
        answer_text: text,
        with_voice: !muted,
      })

      setQi(res.question_index)

      // Evaluation message
      setMsgs((m) => [
        ...m,
        { fb: true, content: `Score: ${res.score}/10 — ${res.feedback}` },
      ])

      if (res.is_finished) {
        setDone(true)
        setFinalReport(res.final_report)
        setMsgs((m) => [
          ...m,
          { report: true, data: res.final_report },
        ])
      } else if (res.next_question) {
        setMsgs((m) => [
          ...m,
          { role: 'interviewer', content: res.next_question },
        ])
        if (!muted) {
          if (res.audio_base64) {
            const snd = new Audio(`data:audio/mp3;base64,${res.audio_base64}`)
            snd.play()
          } else {
            speak(res.next_question)
          }
        }
      }
    } catch (err) {
      console.error('Error submitting answer:', err)
      setMsgs((m) => [...m, { fb: true, content: detailOf(err) || 'Failed to record answer with server.' }])
      setV(text) // keep what they said so it can be sent again
    } finally {
      setBusy(false)
      setThinking(false)
    }
  }

  // Voice input: tap the orb to start, tap again to stop and send
  const toggleVoiceInput = () => {
    if (done) return
    if (listening) { stopListen(); return }
    if (busy) return
    if (!supported) {
      alert('Speech recognition is not supported in this browser. Use Chrome or Edge, or type your answer.')
      return
    }
    stop() // silence the interviewer so the mic does not hear it
    start()
  }
  const goCourses = (rep) => {
    const areas = [
      ...(rep.improvements || []).map((x) => x.area),
      ...(rep.per_question || []).filter((x) => x.topic && x.score <= 6).map((x) => x.topic),
    ].filter(Boolean)
    const unique = [...new Set(areas.map((a) => String(a).trim()))].slice(0, 2)
    try {
      localStorage.setItem('ark_courses_seed', JSON.stringify({ role: role.trim(), areas: unique, source: 'interview', at: Date.now() }))
    } catch { /* ignore */ }
    window.location.hash = '#courses'
  }
  const status = listening
    ? 'Listening to your microphone…'
    : speaking
    ? 'Interviewer speaking…'
    : thinking
    ? 'Interviewer is evaluating…'
    : busy
    ? 'Processing…'
    : done
    ? 'Interview finished'
    : 'Your turn to answer'

  return (
    <section className="pond pg" ref={pond}>
      <div className="pg-in fixed">
        <header className="pg-head">
          <h1 className="px sm" style={{ color: '#111' }}>MOCK INTERVIEW</h1>
          <span className="mcp-badge">
            <i /> Live AI interviewer · voice
          </span>
        </header>

        <div className="ivx">
          <section className="ask chatc">
            <span className="corner">
              <Orb size={26} state={speaking ? 'talking' : 'idle'} palette="blue" getLevel={getLevel} />
            </span>
            <header className="chat-hd">
              <div className="agent">
                <div className="who">
                  <b>{co} · {TYPE[roundType] || roundType} Round</b>
                  <small>{status}</small>
                </div>
              </div>
              <div className="hd-right">
                <div className="qprog">
                  <small>
                    Question {Math.min(qi + 1, totalQ)} / {totalQ} · {clock(sec)}
                  </small>
                  <div className="bar">
                    <i style={{ width: (Math.min(qi, totalQ) / totalQ) * 100 + '%', background: '#d9573a' }} />
                  </div>
                </div>
                <button
                  className="pbtn sq"
                  onClick={() => setMuted(!muted)}
                  aria-label={muted ? 'Unmute voice' : 'Mute voice'}
                  title={muted ? 'Unmute voice' : 'Mute voice'}
                >
                  {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
              </div>
            </header>

            <div className="log">
              {msgs.map((m, k) => {
                if (m.tool) {
                  return (
                    <div key={k} className="toolc">
                      <i />
                      <span>
                        <b>{m.server}</b> {m.call} <em>→ {m.out}</em>
                      </span>
                    </div>
                  )
                }
                if (m.report) {
                  const rep = m.data || {}
                  return (
                    <div key={k} className="rep">
                      <b>Final Bar Raiser Report · {co}</b>
                      {(rep.metrics || []).map(([n, sc]) => (
                        <div className="rrow" key={n}>
                          <span>{n}</span>
                          <div className="bar">
                            <i style={{ width: sc * 10 + '%', background: sc >= 8 ? '#6aaa3a' : sc >= 6 ? '#e0a43a' : '#d9573a' }} />
                          </div>
                          <b>{sc}/10</b>
                        </div>
                      ))}
                      <p style={{ marginTop: '8px', fontSize: '13px', lineHeight: '1.5' }}>
                        <b>Verdict:</b> {rep.verdict} — {rep.summary}
                      </p>
                      {rep.per_question?.length > 0 && (
                        <small style={{ display: 'block', marginTop: 6 }}>
                          {rep.per_question.map((q, i) => `Q${i + 1}: ${q.score}/10${q.topic ? ' (' + q.topic + ')' : ''}`).join('  ·  ')}
                        </small>
                      )}
                      {rep.strengths?.length > 0 && (
                        <div style={{ marginTop: 8 }}><b>Strengths</b>{rep.strengths.map((t) => <small key={t} style={{ display: 'block' }}>+ {t}</small>)}</div>
                      )}
                      {rep.improvements?.length > 0 && (
                        <div style={{ marginTop: 8 }}>
                          <b>What to improve</b>
                          {rep.improvements.map((x) => (
                            <small key={x.area} style={{ display: 'block', marginTop: 6 }}><b>{x.area}.</b> {x.why} Practise: {x.practise}</small>
                          ))}
                          <button className="pbtn" onClick={() => goCourses(rep)} style={{ display: 'inline-block', marginTop: 8 }}>Find courses for these gaps</button>
                        </div>
                      )}
                      {rep.ai_generated === false && (
                        <small style={{ display: 'block', marginTop: 6, color: '#888' }}>Basic report: the AI analysis was unavailable, so this is only your average score.</small>
                      )}
                      <a className="pbtn" href="#interviews" style={{ display: 'inline-block', marginTop: 10, marginRight: 8 }}>View interview history</a>
                      <button className="pbtn dark" onClick={() => beginSession(co, roundType)} style={{ marginTop: '12px' }}>
                        Start New Interview
                      </button>
                    </div>
                  )
                }
                return (
                  <div key={k} className={'cm' + (m.me ? ' me' : '') + (m.fb ? ' fb' : '')}>
                    {m.content || m.t}
                  </div>
                )
              })}
              {thinking && <div className="cm dots"><span /><span /><span /></div>}
              {listening && (
                <div className="cm me listen">
                  <i /><i /><i /><i /><i />
                  <em>{interim || 'Listening to your voice…'}</em>
                </div>
              )}
              <div ref={end} />
            </div>

            <div className="composer">
              <button
                className={`orbtn ${listening ? 'listening' : ''}`}
                onClick={toggleVoiceInput}
                disabled={(busy && !listening) || done}
                aria-label="Speak response"
                title="Tap to speak your answer"
              >
                <Orb size={22} state={listening ? 'listening' : 'idle'} palette="koi" />
              </button>
              <input
                value={v}
                onChange={(e) => setV(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submitAnswer(v)}
                placeholder={done ? 'Interview concluded.' : 'Type your technical answer, or tap the orb to speak...'}
                aria-label="Your answer"
                disabled={busy || done || listening}
              />
              <button
                className="pbtn send"
                onClick={() => submitAnswer(v)}
                disabled={busy || done || !v.trim()}
                aria-label="Send"
              >
                ↑
              </button>
            </div>
          </section>

          {/* Right sidebar with dynamic companies & round selections */}
          <aside className="iv-side">
            <div className="ask cx proc">
              <header className="between">
                <b>Target Company</b>
                <span className="chip soft">{co}</span>
              </header>
              <label className="srch">
                <Search size={14} color="#8b8b85" />
                <input
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                  placeholder="Search company (Google, Amazon...)"
                  aria-label="Search companies"
                />
              </label>
              {companiesErr && (
                <small style={{ display: 'block', color: '#d9573a', marginTop: 6 }}>
                  {companiesErr} <button className="pbtn" onClick={loadCompanies}>Retry</button>
                </small>
              )}
              <div className="seg">
                {matches.map((c) => (
                  <button key={c} className={c === co ? 'on' : ''} onClick={() => setCo(c)}>
                    {c}
                  </button>
                ))}
                {find.trim() && !companies.some((c) => c.toLowerCase() === find.trim().toLowerCase()) && (
                  <button className={co === find.trim() ? 'on' : ''} onClick={() => setCo(find.trim().slice(0, 100))}>
                    Interview at {find.trim()}
                  </button>
                )}
              </div>

              <div style={{ marginTop: '14px' }}>
                <small style={{ fontWeight: '600', color: '#555' }}>Round Type</small>
                <div className="seg" style={{ marginTop: '6px' }}>
                  {['coding', 'design', 'behavioral'].map((t) => (
                    <button
                      key={t}
                      className={t === roundType ? 'on' : ''}
                      onClick={() => setRoundType(t)}
                    >
                      {TYPE[t]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounds" style={{ marginTop: '12px' }}>
                {(companyData.rounds || []).map((r, k) => (
                  <button
                    key={k}
                    className={'rnd' + (r.type === roundType ? ' on' : '')}
                    onClick={() => setRoundType(r.type)}
                  >
                    <span className="n">{k + 1}</span>
                    <span className="t">
                      <b>{r.name}</b>
                      <small>{r.focus}</small>
                    </span>
                    <small className="mins">{r.mins}m</small>
                  </button>
                ))}
              </div>
              <small className="tipx" style={{ marginTop: '10px' }}>
                {companyData.tip}
              </small>
            </div>

            <div className="ask cx">
              <header className="between"><b>Your background</b><small>{resume.current ? 'resume in use' : 'optional'}</small></header>
              <input
                value={role}
                onChange={(e) => setRole(e.target.value.slice(0, 100))}
                placeholder="Target role, e.g. Backend Engineer"
                aria-label="Target role"
                style={{ width: '100%', boxSizing: 'border-box', font: 'inherit', fontSize: 12, padding: '6px 8px', borderRadius: 8, border: '1px solid #e2ded3', background: 'transparent', marginTop: 8 }}
              />
              <textarea
                value={resumeDraft}
                onChange={(e) => setResumeDraft(e.target.value.slice(0, 6000))}
                rows={4}
                placeholder="Paste your resume text so questions come from your own projects"
                aria-label="Resume text"
                style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', font: 'inherit', fontSize: 12, padding: 8, borderRadius: 8, border: '1px solid #e2ded3', background: 'transparent', marginTop: 8 }}
              />
              <button className="pbtn dark" onClick={applyBackground} disabled={busy} style={{ marginTop: 8 }}>Apply and restart</button>
            </div>
          </aside>
        </div>
      </div>
    </section>
  )
}
