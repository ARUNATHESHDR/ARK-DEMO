import { useEffect, useRef, useState } from 'react'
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
    </section>
  )
}
