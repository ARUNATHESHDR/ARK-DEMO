import { useCallback, useEffect, useRef, useState } from 'react'

// Speech-to-text for the candidate's answers (browser Web Speech API, Chrome and Edge).
// Tap once to start, tap again to stop; the full text goes to onResult ('' when nothing was heard).
// onError gets the browser's error code ('not-allowed', 'network', ...).
export default function useListen({ lang = 'en-IN', onResult, onError } = {}) {
  const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const rec = useRef(null), latest = useRef('')
  const cbs = useRef({})
  cbs.current = { onResult, onError }

  const start = useCallback(() => {
    if (!SR || rec.current) return
    const r = new SR()
    r.lang = lang
    r.continuous = true
    r.interimResults = true
    latest.current = ''
    r.onresult = (e) => {
      let text = ''
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript + ' '
      latest.current = text.trim()
      setInterim(latest.current)
    }
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return
      r.errored = true
      cbs.current.onError?.(e.error)
    }
    r.onend = () => {
      if (rec.current === r) { rec.current = null; setListening(false); setInterim('') }
      if (!r.skip && !r.errored) cbs.current.onResult?.(latest.current)
    }
    rec.current = r
    try { r.start(); setListening(true) } catch { rec.current = null }
  }, [SR, lang])

  const stop = useCallback(() => { try { rec.current?.stop() } catch { /* already stopped */ } }, [])

  const abort = useCallback(() => {
    const r = rec.current
    if (!r) return
    r.skip = true
    rec.current = null
    setListening(false); setInterim('')
    try { r.abort() } catch { /* already stopped */ }
  }, [])

  useEffect(() => abort, [abort])

  return { supported: !!SR, listening, interim, start, stop, abort }
}
