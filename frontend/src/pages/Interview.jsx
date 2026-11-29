import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, Volume2, VolumeX, Mic, Send, RefreshCw } from 'lucide-react'
import Orb from '../components/Orb.jsx'
import usePond from '../hooks/usePond.js'
import useSpeech from '../hooks/useSpeech.js'
import { startInterview, answerInterview, fetchCompanies } from '../api.js'

const TYPE = { coding: 'Coding', design: 'Design', behavioral: 'Behavioral' }
const clock = (s) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')

export default function Interview() {
  const pond = useRef(null), end = useRef(null), sid = useRef(0)
  usePond(pond)
  const { speaking, muted, setMuted, speak, stop, getLevel } = useSpeech()

  const [companyProfiles, setCompanyProfiles] = useState({})
  const [co, setCo] = useState('Google')
  const [roundType, setRoundType] = useState('coding')
  const [role, setRole] = useState('Software Engineer')
  const [sessionId, setSessionId] = useState(null)

  const [msgs, setMsgs] = useState([])
  const [qi, setQi] = useState(0)
  const [totalQ, setTotalQ] = useState(3)
  const [busy, setBusy] = useState(false)
  const [thinking, setThinking] = useState(false)
  const [listening, setListening] = useState(false)
  const [sec, setSec] = useState(0)
  const [v, setV] = useState('')
  const [find, setFind] = useState('')
  const [done, setDone] = useState(false)
  const [finalReport, setFinalReport] = useState(null)

  useEffect(() => {
    fetchCompanies().then((data) => {
      setCompanyProfiles(data)
    }).catch(console.error)
  }, [])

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
    stop()
    setMsgs([])
    setQi(0)
    setSec(0)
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
      })
      setSessionId(res.session_id)
      setTotalQ(res.total_questions || 3)
      setQi(res.question_index)

      const introMsg = {
        role: 'interviewer',
        content: res.interviewer_message,
      }
      setMsgs([
        {
          tool: true,
          server: 'ARK Live Interviewer Agent',
          call: `start_session(company="${targetCo}", role="${role}", round="${targetRound}")`,
          out: `Session #${res.session_id} initialized with Groq Qwen 2.5/Llama 3.3 engine`,
        },
        introMsg,
      ])

      // Speak using Web Speech API fallback or base64 audio
      if (!muted) {
        if (res.audio_base64) {
          const snd = new Audio(`data:audio/mp3;base64,${res.audio_base64}`)
          snd.play()
        } else {
          speak(res.interviewer_message)
        }
      }
    } catch (err) {
      console.error('Failed to start interview:', err)
      setMsgs((m) => [...m, { t: 'Error connecting to interview server. Ensure backend is running.' }])
    } finally {
      setBusy(false)
      setThinking(false)
    }
  }

  useEffect(() => {
    if (companies.length > 0) {
      beginSession(co, roundType)
    }
  }, [co, roundType])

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
      setMsgs((m) => [...m, { t: 'Failed to record answer with server.' }])
    } finally {
      setBusy(false)
      setThinking(false)
    }
  }

  // Voice Speech Recognition integration
  const toggleVoiceInput = () => {
    if (busy || done) return
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      alert('Speech recognition is not supported in this browser. Please type your answer.')
      return
    }

    if (listening) {
      setListening(false)
      return
    }

    stop()
    const rec = new SpeechRecognition()
    rec.continuous = false
    rec.interimResults = false
    rec.lang = 'en-US'

    setListening(true)
    rec.onresult = (evt) => {
      const transcript = evt.results[0][0].transcript
      setListening(false)
      setV(transcript)
      submitAnswer(transcript)
    }
    rec.onerror = () => {
      setListening(false)
    }
    rec.onend = () => {
      setListening(false)
    }
    rec.start()
  }

  const status = listening
    ? 'Listening to your microphone…'
    : speaking
    ? 'Interviewer speaking…'
    : thinking
    ? 'Interviewer evaluating with Groq LLM…'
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
            <i /> Live Groq & ElevenLabs Voice Pipeline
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
                  <em>Listening to your voice…</em>
                </div>
              )}
              <div ref={end} />
            </div>

            <div className="composer">
              <button
                className={`orbtn ${listening ? 'listening' : ''}`}
                onClick={toggleVoiceInput}
                disabled={busy || done}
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
                disabled={busy || done}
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
              <div className="seg">
                {matches.map((c) => (
                  <button key={c} className={c === co ? 'on' : ''} onClick={() => setCo(c)}>
                    {c}
                  </button>
                ))}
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
          </aside>
        </div>
      </div>
    </section>
  )
}
