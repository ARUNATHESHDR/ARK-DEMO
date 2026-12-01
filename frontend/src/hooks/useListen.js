import { useCallback, useEffect, useRef, useState } from 'react'
import { transcribeAudio } from '../api.js'

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
]

function pickMimeType() {
  if (typeof MediaRecorder === 'undefined') return ''
  for (const type of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(type)) return type
  }
  return ''
}

function extFromMime(mime) {
  if (!mime) return 'webm'
  if (mime.includes('mp4')) return 'mp4'
  if (mime.includes('ogg')) return 'ogg'
  if (mime.includes('wav')) return 'wav'
  return 'webm'
}

// ElevenLabs Speech-to-Text hook using MediaRecorder + /voice/stt (or custom audio handler).
// Tap start() to record, tap stop() to send the audio to ElevenLabs Scribe STT.
export default function useListen({ lang = null, onResult, onAudio, onError } = {}) {
  const supported =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'

  const [listening, setListening] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [interim, setInterim] = useState('')

  const recorderRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const abortedRef = useRef(false)
  const audioCtxRef = useRef(null)
  const analyserRef = useRef(null)
  const freqDataRef = useRef(null)
  const levelRef = useRef(0)

  const cbsRef = useRef({})
  cbsRef.current = { lang, onResult, onAudio, onError }

  const stopTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {})
    }
    audioCtxRef.current = null
    analyserRef.current = null
    freqDataRef.current = null
    levelRef.current = 0
  }, [])

  const getLevel = useCallback(() => {
    const analyser = analyserRef.current
    const data = freqDataRef.current
    if (analyser && data && recorderRef.current?.state === 'recording') {
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128
        sum += v * v
      }
      const rms = Math.sqrt(sum / data.length)
      const scaled = Math.min(1, rms * 5.0)
      levelRef.current = levelRef.current * 0.5 + scaled * 0.5
      return levelRef.current
    }
    levelRef.current *= 0.85
    return levelRef.current
  }, [])

  const start = useCallback(async () => {
    if (!supported) {
      cbsRef.current.onError?.('not-supported')
      return
    }
    if (recorderRef.current || transcribing) return

    abortedRef.current = false
    chunksRef.current = []

    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (err) {
      const name = err?.name || ''
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        cbsRef.current.onError?.('not-allowed')
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        cbsRef.current.onError?.('no-mic')
      } else {
        cbsRef.current.onError?.('mic-error', err?.message)
      }
      return
    }

    streamRef.current = stream

    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (Ctx) {
        const ctx = new Ctx()
        const src = ctx.createMediaStreamSource(stream)
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 256
        src.connect(analyser)
        audioCtxRef.current = ctx
        analyserRef.current = analyser
        freqDataRef.current = new Uint8Array(analyser.frequencyBinCount)
      }
    } catch {
      // Live mic level visualization is optional
    }

    const mimeType = pickMimeType()
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
    recorderRef.current = recorder

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunksRef.current.push(e.data)
      }
    }

    recorder.onstop = async () => {
      const wasAborted = abortedRef.current
      const actualMime = recorder.mimeType || mimeType || 'audio/webm'
      const chunks = chunksRef.current
      recorderRef.current = null
      chunksRef.current = []
      stopTracks()
      setListening(false)

      if (wasAborted) {
        setInterim('')
        return
      }

      const blob = new Blob(chunks, { type: actualMime })
      if (!blob.size) {
        setInterim('')
        cbsRef.current.onResult?.('')
        return
      }

      const filename = `recording.${extFromMime(actualMime)}`
      setTranscribing(true)
      setInterim('Transcribing with ElevenLabs…')

      try {
        if (cbsRef.current.onAudio) {
          await cbsRef.current.onAudio(blob, filename)
        } else {
          const res = await transcribeAudio(blob, filename, cbsRef.current.lang)
          cbsRef.current.onResult?.((res?.text || '').trim())
        }
      } catch (err) {
        cbsRef.current.onError?.('stt-error', err?.message)
      } finally {
        setTranscribing(false)
        setInterim('')
      }
    }

    recorder.onerror = () => {
      abortedRef.current = true
      recorderRef.current = null
      stopTracks()
      setListening(false)
      setInterim('')
      cbsRef.current.onError?.('recorder-error')
    }

    recorder.start(250)
    setListening(true)
    setInterim('Listening… tap the orb when done')
  }, [stopTracks, supported, transcribing])

  const stop = useCallback(() => {
    const rec = recorderRef.current
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop()
      } catch {
        stopTracks()
        setListening(false)
      }
    }
  }, [stopTracks])

  const abort = useCallback(() => {
    abortedRef.current = true
    const rec = recorderRef.current
    recorderRef.current = null
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop()
      } catch {
        // ignore
      }
    }
    stopTracks()
    setListening(false)
    setTranscribing(false)
    setInterim('')
  }, [stopTracks])

  useEffect(() => abort, [abort])

  return { supported, listening, transcribing, interim, start, stop, abort, getLevel }
}
