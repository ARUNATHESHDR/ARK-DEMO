import { useEffect, useRef, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import Orb from '../components/Orb.jsx'
import useListen from '../hooks/useListen.js'
import usePond from '../hooks/usePond.js'
import { useVoice } from '../voice.jsx'

const asks = [
  ['Tailor my resume', 'resume'],
  ['Find jobs', 'jobs'],
  ['Practice an interview', 'interview'],
  ['Check my progress', 'progress'],
  ['Find a course', 'courses'],
]
const lines = [
  'What role are you aiming for?',
  'Which resume should we sharpen?',
  'Ready to rehearse an interview?',
  'How is your practice going?',
  'Looking for a course to learn next?',
]

const fallbackRoute = (text) => {
  const s = text.toLowerCase()
  return /resume|cv/.test(s)
    ? 'resume'
    : /interview/.test(s)
    ? 'interview'
    : /hack/.test(s)
    ? 'hackathons'
    : /leet|code|progress/.test(s)
    ? 'progress'
    : 'courses'
}

export default function Landing({ go }) {
  const [dark, setDark] = useState(() => {
    try {
      const saved = localStorage.getItem('ark_theme') === 'dark'
      document.documentElement.classList.toggle('dark', saved)
      return saved
    } catch {
      return false
    }
  })

  const toggleTheme = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    try {
      localStorage.setItem('ark_theme', next ? 'dark' : 'light')
    } catch {}
  }
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const [routing, setRouting] = useState(false)
  const [voiceErr, setVoiceErr] = useState('')
  const pond = useRef(null)
  usePond(pond)

  const { speaking, stop: stopSpeech, getLevel: getSpeechLevel, routeByText, routeByAudio, voiceStatus } = useVoice()

  const { supported, listening, transcribing, start, stop: stopListen, getLevel: getMicLevel } = useListen({
    onAudio: async (blob, filename) => {
      setRouting(true)
      setVoiceErr('')
      try {
        const res = await routeByAudio(blob, filename)
        if (res?.transcript) setQ(res.transcript)
      } catch (err) {
        setVoiceErr(err?.message || 'ElevenLabs voice navigation failed.')
      } finally {
        setRouting(false)
      }
    },
    onError: (code, msg) => {
      if (code === 'not-allowed') setVoiceErr('Microphone access blocked. Allow it in your browser bar.')
      else if (code === 'no-mic') setVoiceErr('No microphone found on this device.')
      else setVoiceErr(msg || 'Could not capture voice input.')
    },
  })

  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % lines.length), 3200)
    return () => clearInterval(t)
  }, [])

  const send = async () => {
    const text = q.trim()
    if (!text || routing) return
    setVoiceErr('')
    setRouting(true)
    try {
      await routeByText(text)
    } catch {
      go(fallbackRoute(text))
    } finally {
      setRouting(false)
    }
  }

  const key = (e) => {
    if (e.key === 'Enter') send()
    if (e.key === 'Escape') {
      setQ('')
      setVoiceErr('')
    }
  }

  const toggleListen = () => {
    setVoiceErr('')
    if (listening) {
      stopListen()
      return
    }
    if (transcribing || routing) return
    if (!supported) {
      setVoiceErr('Microphone recording is not supported in this browser.')
      return
    }
    stopSpeech()
    setQ('')
    start()
  }

  const busyVoice = transcribing || routing
  const orbState = listening ? 'listening' : speaking ? 'talking' : 'idle'

  const hintText = voiceErr
    ? voiceErr
    : listening
    ? 'Listening… tap the orb again to navigate'
    : busyVoice
    ? 'Transcribing & routing via ElevenLabs…'
    : voiceStatus.configured === false
    ? 'Add ELEVENLABS_API_KEY in backend/.env for ElevenLabs voice · ↵ ask'
    : 'esc clear · ↵ ask · tap the orb for ElevenLabs voice navigation'

  return (
    <section className="pond" ref={pond}>
      <div className="pond-in">
        <h1 aria-live="off">
          <span key={i}>{lines[i]}</span>
        </h1>
        <div className="ask">
          <div className="ask-top">
            <button
              type="button"
              className="orbtn"
              onClick={toggleListen}
              disabled={busyVoice}
              aria-label={listening ? 'Stop listening and navigate' : 'Speak your navigation request'}
              title={listening ? 'Tap to finish speaking' : 'Tap to speak (ElevenLabs)'}
            >
              <Orb
                size={24}
                state={orbState}
                palette={listening ? 'koi' : speaking ? 'blue' : 'koi'}
                getLevel={listening ? getMicLevel : getSpeechLevel}
              />
            </button>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={key}
              disabled={listening || busyVoice}
              placeholder={
                listening
                  ? 'Listening… speak your destination or command'
                  : busyVoice
                  ? 'Transcribing via ElevenLabs…'
                  : 'Start typing, or tap the orb and speak…'
              }
              aria-label="Ask Ark"
              autoFocus
            />
          </div>
          <div className="ask-foot">
            <span className={'hint' + (voiceErr ? ' err' : '')}>{hintText}</span>
            <button type="button" onClick={send} disabled={listening || busyVoice || !q.trim()} aria-label="Ask">
              ↑
            </button>
          </div>
        </div>
        <div className="chips">
          {asks.map(([t, p]) => (
            <button key={p} onClick={() => go(p)}>
              {t}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={toggleTheme}
        aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
        title={dark ? 'Light mode' : 'Dark mode'}
        style={{
          position: 'fixed',
          bottom: '18px',
          right: '18px',
          width: '36px',
          height: '36px',
          borderRadius: '50%',
          border: '1px solid rgba(128,128,128,0.28)',
          background: dark ? '#1a1b1e' : '#ffffff',
          color: dark ? '#f4f4f0' : '#111111',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
          zIndex: 50,
          transition: 'transform 0.15s ease, background 0.2s ease',
        }}
      >
        {dark ? <Sun size={16} /> : <Moon size={16} />}
      </button>
    </section>
  )
}
