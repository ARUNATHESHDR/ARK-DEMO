import { useEffect, useRef, useState } from 'react'
import { Search, Volume2, VolumeX, Play } from 'lucide-react'
import Orb from '../components/Orb.jsx'
import usePond from '../hooks/usePond.js'
import useListen from '../hooks/useListen.js'
import { NAV_SEED_KEY, useVoice } from '../voice.jsx'
import { startInterview, answerInterview, fetchCompanies } from '../api.js'

const TYPE = { coding: 'Coding', design: 'Design', behavioral: 'Behavioral' }
const clock = (s) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')

const GREETING_TEXT =
  "Hi! I'm your ARK AI interviewer. Please choose a target company and round type, then click Start Interview whenever you're ready."

const detailOf = (err) => {
  try {
    const j = JSON.parse(String(err.message).replace(/^API Error \d+: /, ''))
    return typeof j.detail === 'string' ? j.detail : null
  } catch {
    return String(err?.message || '') || null
  }
}

const SEED_KEY = 'ark_interview_seed'

const readSeed = () => {
  const out = {}
  try {
    const s = JSON.parse(localStorage.getItem(SEED_KEY) || 'null')
    if (s && typeof s === 'object' && (!s.at || Date.now() - s.at <= 6 * 60 * 60 * 1000)) {
      if (s.role) out.role = String(s.role).slice(0, 100)
      if (s.company) out.company = String(s.company).slice(0, 100)
      if (s.resume) out.resume = String(s.resume).slice(0, 6000)
    }
  } catch {
    // ignore
  }
  try {
    const nav = JSON.parse(sessionStorage.getItem(NAV_SEED_KEY) || 'null')
    if (nav && typeof nav === 'object' && (!nav.at || Date.now() - nav.at <= 60 * 1000)) {
      if (nav.company) out.company = String(nav.company).slice(0, 100)
      if (nav.round_type) out.round_type = String(nav.round_type)
    }
    sessionStorage.removeItem(NAV_SEED_KEY)
  } catch {
    // ignore
  }
  return out
}

export default function Interview() {
  const pond = useRef(null), end = useRef(null), sid = useRef(0)
  usePond(pond)
  const seedRef = useRef(null)
  if (seedRef.current === null) seedRef.current = readSeed()
  const seed = seedRef.current

  const {
    speaking,
    muted,
    setMuted,
    speak,
    speakAudioBase64,
    playPendingAudio,
    canReplayAudio,
    stop,
    getLevel,
    voiceStatus,
    error: voiceError,
  } = useVoice()
  const {
    supported,
    listening,
    transcribing,
    interim,
    start,
    stop: stopListen,
    abort,
    getLevel: getMicLevel,
  } = useListen({
    onResult: (t) =>
      t
        ? submitAnswer(t)
        : setMsgs((m) => [
            ...m,
            { fb: true, content: "I didn't catch that. Tap the orb and try again, or type your answer." },
          ]),
    onError: (code, msg) =>
      setMsgs((m) => [
        ...m,
        {
          fb: true,
          content:
            code === 'not-allowed'
              ? 'Microphone access is blocked. Allow it in the browser address bar, or type your answer.'
              : code === 'no-mic'
              ? 'No microphone detected on this device. Type your answer below.'
              : msg || 'ElevenLabs speech-to-text failed. Type your answer instead.',
        },
      ]),
  })

  const [companyProfiles, setCompanyProfiles] = useState({})
  const [co, setCo] = useState(seed.company || 'Google')
  const [roundType, setRoundType] = useState(seed.round_type || 'coding')
  const [role, setRole] = useState(seed.role || 'Software Engineer')
  const [sessionId, setSessionId] = useState(null)

  const [msgs, setMsgs] = useState([{ role: 'interviewer', content: GREETING_TEXT }, { lobby: true }])
  const [qi, setQi] = useState(0)
  const [totalQ, setTotalQ] = useState(3)
  const [busy, setBusy] = useState(false)
  const [thinking, setThinking] = useState(false)
  const [sec, setSec] = useState(0)
  const [v, setV] = useState('')
  const [find, setFind] = useState('')
  const [done, setDone] = useState(false)
  const [companiesErr, setCompaniesErr] = useState('')
  const [resumeDraft, setResumeDraft] = useState(seed.resume || '')
  const [bgSaved, setBgSaved] = useState(false)
  const resume = useRef(seed.resume || '')

  const loadCompanies = () => {
    setCompaniesErr('')
    fetchCompanies()
      .then(setCompanyProfiles)
      .catch((err) => {
        console.error(err)
        setCompaniesErr('Could not load the company list from the interview server.')
      })
  }
  useEffect(() => {
    loadCompanies()
  }, [])
  useEffect(() => {
    try {
      localStorage.removeItem(SEED_KEY)
    } catch {
      /* ignore */
    }
  }, [])

  // Greet the user via ElevenLabs TTS on initial page entry without starting the interview yet
  useEffect(() => {
    if (!muted) {
      speak(GREETING_TEXT)
    }
    return () => {
      stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const companies = Object.keys(companyProfiles)
  const companyData = companyProfiles[co] || {
    tip: 'Think out loud, state time and space complexity, and discuss trade-offs proactively.',
    rounds: [{ name: 'Technical Coding', type: 'coding', mins: 45, focus: 'Algorithms and Data Structures' }],
  }

  const matches = companies.filter((c) => c.toLowerCase().includes(find.trim().toLowerCase()))

  // Timer only runs while an interview is active
  useEffect(() => {
    if (!sessionId || done) return
    const t = setInterval(() => setSec((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [sessionId, done])

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [msgs, thinking, listening, transcribing])

  const resetToLobby = (nextCo, nextRound) => {
    sid.current++
    stop()
    abort()
    setSessionId(null)
    setQi(0)
    setSec(0)
    setBusy(false)
    setThinking(false)
    setDone(false)
    setV('')
    setMsgs([
      {
        role: 'interviewer',
        content: `Ready for your ${nextCo} ${TYPE[nextRound] || nextRound} round. Click Start Interview below when you're ready to begin.`,
      },
      { lobby: true },
    ])
  }

  const selectCompany = (nextCo) => {
    if (nextCo === co) return
    setCo(nextCo)
    if (sessionId || done) {
      resetToLobby(nextCo, roundType)
    }
  }

  const selectRound = (nextRound) => {
    if (nextRound === roundType) return
    setRoundType(nextRound)
    if (sessionId || done) {
      resetToLobby(co, nextRound)
    }
  }

  const beginSession = async (targetCo = co, targetRound = roundType) => {
    const sess = ++sid.current
    stop()
    abort()
    setMsgs([])
    setQi(0)
    setSec(0)
    setSessionId(null)
    setBusy(true)
    setThinking(true)
    setDone(false)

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

      if (!muted) {
        if (res.audio_base64) {
          speakAudioBase64(res.audio_base64, res.interviewer_message)
        } else {
          speak(res.interviewer_message)
        }
      }
    } catch (err) {
      if (sid.current !== sess) return
      console.error('Failed to start interview:', err)
      setMsgs([
        {
          fb: true,
          content:
            detailOf(err) ||
            'Could not start the interview. Make sure the backend is running on port 8000, then click Start Interview again.',
        },
        { lobby: true },
      ])
    } finally {
      if (sid.current === sess) {
        setBusy(false)
        setThinking(false)
      }
    }
  }

  const applyBackground = () => {
    resume.current = resumeDraft.trim().slice(0, 6000)
    if (sessionId) {
      beginSession(co, roundType)
    } else {
      setBgSaved(true)
      setTimeout(() => setBgSaved(false), 2000)
    }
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
      setMsgs((m) => [...m, { fb: true, content: `Score: ${res.score}/10 — ${res.feedback}` }])

      if (res.is_finished) {
        setDone(true)
        setMsgs((m) => [...m, { report: true, data: res.final_report }])
        if (!muted) {
          const verdictText = `Interview complete! ${res.feedback} Your result is ${res.final_report?.verdict || 'ready'}.`
          if (res.audio_base64) {
            speakAudioBase64(res.audio_base64, verdictText)
          } else {
            speak(verdictText)
          }
        }
      } else if (res.next_question) {
        setMsgs((m) => [...m, { role: 'interviewer', content: res.next_question }])
        if (!muted) {
          const spoken = `${res.feedback} Moving to the next question: ${res.next_question}`
          if (res.audio_base64) {
            speakAudioBase64(res.audio_base64, spoken)
          } else {
            speak(spoken)
          }
        }
      }
    } catch (err) {
      console.error('Error submitting answer:', err)
      setMsgs((m) => [...m, { fb: true, content: detailOf(err) || 'Failed to record answer with server.' }])
      setV(text)
    } finally {
      setBusy(false)
      setThinking(false)
    }
  }

  const toggleVoiceInput = () => {
    if (!sessionId || done || transcribing) return
    if (listening) {
      stopListen()
      return
    }
    if (busy) return
    if (!supported) {
      setMsgs((m) => [
        ...m,
        { fb: true, content: 'Microphone recording is not supported in this browser. Type your answer below.' },
      ])
      return
    }
    stop()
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
    : transcribing
    ? 'Transcribing with ElevenLabs…'
    : speaking
    ? 'Interviewer speaking (ElevenLabs)…'
    : thinking
    ? 'Interviewer is evaluating…'
    : busy
    ? 'Starting interview…'
    : !sessionId
    ? 'Choose a company and click Start Interview'
    : done
    ? 'Interview finished'
    : 'Your turn to answer'

  return (
    <section className="pond pg fixed-pg" ref={pond}>
      <div className="pg-in fixed">
        <header className="pg-head">
          <h1 className="px sm" style={{ color: '#111' }}>MOCK INTERVIEW</h1>
          <span className="mcp-badge">
            <i /> {voiceStatus.configured ? 'ElevenLabs Voice · Live AI Interviewer' : 'ElevenLabs key missing in .env'}
          </span>
        </header>

        <div className="ivx">
          <section className="ask chatc">
            <header className="chat-hd">
              <div className="agent" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: '12px', textAlign: 'left' }}>
                <Orb size={28} state={speaking ? 'talking' : 'idle'} palette="blue" getLevel={getLevel} />
                <div className="who">
                  <b>{co} · {TYPE[roundType] || roundType} Round</b>
                  <small>{voiceError || status}</small>
                </div>
              </div>
              <div className="hd-right">
                <div className="qprog">
                  <small>
                    {sessionId ? `Question ${Math.min(qi + 1, totalQ)} / ${totalQ}` : 'Ready to start'} · {clock(sec)}
                  </small>
                  <div className="bar">
                    <i
                      style={{
                        width: (sessionId ? Math.min(qi, totalQ) / totalQ : 0) * 100 + '%',
                        background: '#d9573a',
                      }}
                    />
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
                {canReplayAudio && (
                  <button
                    className="pbtn sq"
                    onClick={playPendingAudio}
                    aria-label="Play AI voice"
                    title="Play AI voice"
                  >
                    <Play size={16} />
                  </button>
                )}
              </div>
            </header>

            <div className="log">
              {msgs.map((m, k) => {
                if (m.lobby) {
                  return (
                    <div key={k} className="lobby-card">
                      <div className="lobby-meta">
                        <b>{co} · {TYPE[roundType] || roundType} Round</b>
                        <small>Role: {role || 'Software Engineer'}{resume.current ? ' · Resume attached' : ''}</small>
                      </div>
                      <button
                        className="pbtn dark"
                        onClick={() => beginSession(co, roundType)}
                        disabled={busy}
                      >
                        <Play size={14} /> Start Interview
                      </button>
                    </div>
                  )
                }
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
                        <div style={{ marginTop: 8 }}>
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
                          <button className="pbtn" onClick={() => goCourses(rep)} style={{ display: 'inline-block', marginTop: 8 }}>Find courses for these gaps</button>
                        </div>
                      )}
                      {rep.ai_generated === false && (
                        <small style={{ display: 'block', marginTop: 6, color: '#888' }}>
                          Basic report: the AI analysis was unavailable, so this is only your average score.
                        </small>
                      )}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                        <a className="pbtn" href="#interviews">View interview history</a>
                        <button className="pbtn dark" onClick={() => beginSession(co, roundType)}>
                          Start New Interview
                        </button>
                      </div>
                    </div>
                  )
                }
                return (
                  <div key={k} className={'cm' + (m.me ? ' me' : '') + (m.fb ? ' fb' : '')}>
                    {m.content || m.t}
                  </div>
                )
              })}
              {thinking && (
                <div className="cm dots">
                  <span /><span /><span />
                </div>
              )}
              {(listening || transcribing) && (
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
                disabled={!sessionId || (busy && !listening) || transcribing || done}
                aria-label={listening ? 'Stop recording and transcribe' : 'Speak response'}
                title={
                  !sessionId
                    ? 'Click Start Interview first'
                    : listening
                    ? 'Tap to finish speaking'
                    : 'Tap to speak your answer (ElevenLabs)'
                }
              >
                <Orb
                  size={24}
                  state={listening ? 'listening' : 'idle'}
                  palette="koi"
                  getLevel={listening ? getMicLevel : undefined}
                />
              </button>
              <input
                value={v}
                onChange={(e) => setV(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submitAnswer(v)}
                placeholder={
                  !sessionId
                    ? 'Choose a company on the right and click Start Interview…'
                    : done
                    ? 'Interview concluded.'
                    : listening
                    ? 'Listening… tap the orb again to send'
                    : transcribing
                    ? 'Transcribing via ElevenLabs…'
                    : 'Type your technical answer, or tap the orb to speak...'
                }
                aria-label="Your answer"
                disabled={!sessionId || busy || done || listening || transcribing}
              />
              <button
                className="pbtn send"
                onClick={() => submitAnswer(v)}
                disabled={!sessionId || busy || done || listening || transcribing || !v.trim()}
                aria-label="Send"
              >
                ↑
              </button>
            </div>
          </section>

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
                  <button key={c} className={c === co ? 'on' : ''} onClick={() => selectCompany(c)}>
                    {c}
                  </button>
                ))}
                {find.trim() && !companies.some((c) => c.toLowerCase() === find.trim().toLowerCase()) && (
                  <button
                    className={co === find.trim() ? 'on' : ''}
                    onClick={() => selectCompany(find.trim().slice(0, 100))}
                  >
                    Interview at {find.trim()}
                  </button>
                )}
              </div>

              <div style={{ marginTop: '10px' }}>
                <small style={{ fontWeight: '600', color: '#555' }}>Round Type</small>
                <div className="seg" style={{ marginTop: '6px' }}>
                  {['coding', 'design', 'behavioral'].map((t) => (
                    <button key={t} className={t === roundType ? 'on' : ''} onClick={() => selectRound(t)}>
                      {TYPE[t]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounds" style={{ marginTop: '8px' }}>
                {(companyData.rounds || []).map((r, k) => (
                  <button
                    key={k}
                    className={'rnd' + (r.type === roundType ? ' on' : '')}
                    onClick={() => selectRound(r.type)}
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
              <small className="tipx" style={{ marginTop: '8px' }}>
                {companyData.tip}
              </small>
            </div>

            <div className="ask cx">
              <header className="between">
                <b>Your background</b>
                <small>{resume.current ? 'resume in use' : 'optional'}</small>
              </header>
              <input
                value={role}
                onChange={(e) => setRole(e.target.value.slice(0, 100))}
                placeholder="Target role, e.g. Backend Engineer"
                aria-label="Target role"
                className="side-in"
              />
              <textarea
                value={resumeDraft}
                onChange={(e) => setResumeDraft(e.target.value.slice(0, 6000))}
                rows={4}
                placeholder="Paste your resume text so questions come from your own projects"
                aria-label="Resume text"
                className="side-ta"
              />
              <button className="pbtn dark" onClick={applyBackground} disabled={busy}>
                {sessionId ? 'Apply and restart' : bgSaved ? 'Background saved ✓' : 'Save background'}
              </button>
            </div>
          </aside>
        </div>
      </div>
    </section>
  )
}
