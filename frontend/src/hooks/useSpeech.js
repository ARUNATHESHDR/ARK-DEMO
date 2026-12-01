import { useCallback, useEffect, useRef, useState } from 'react'
import { synthesizeSpeech } from '../api.js'

function base64ToBlob(b64, mime = 'audio/mpeg') {
  const raw = atob(b64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) {
    bytes[i] = raw.charCodeAt(i)
  }
  return new Blob([bytes], { type: mime })
}

// ElevenLabs Text-to-Speech player with real-time Web Audio volume metering for the Orb.
export default function useSpeech() {
  const [speaking, setSpeaking] = useState(false)
  const [muted, setMutedState] = useState(false)
  const [error, setError] = useState('')
  const [canReplayAudio, setCanReplayAudio] = useState(false)

  const mutedRef = useRef(false)
  const runRef = useRef(0)
  const audioRef = useRef(null)
  const pendingAudioRef = useRef(null)
  const blobUrlRef = useRef(null)
  const abortRef = useRef(null)
  const audioCtxRef = useRef(null)
  const analyserRef = useRef(null)
  const freqDataRef = useRef(null)
  const levelRef = useRef(0)

  const getLevel = useCallback(() => {
    const analyser = analyserRef.current
    const data = freqDataRef.current
    if (analyser && data && audioRef.current && !audioRef.current.paused) {
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128
        sum += v * v
      }
      const rms = Math.sqrt(sum / data.length)
      const scaled = Math.min(1, rms * 4.5)
      levelRef.current = levelRef.current * 0.55 + scaled * 0.45
      return levelRef.current
    }
    levelRef.current *= 0.85
    return levelRef.current
  }, [])

  const cleanupAudio = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
    if (audioRef.current) {
      audioRef.current.onended = null
      audioRef.current.onerror = null
      audioRef.current.pause()
      audioRef.current.src = ''
      audioRef.current = null
    }
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current)
      blobUrlRef.current = null
    }
    analyserRef.current = null
    freqDataRef.current = null
    levelRef.current = 0
  }, [])

  const stop = useCallback(() => {
    runRef.current++
    cleanupAudio()
    pendingAudioRef.current = null
    setCanReplayAudio(false)
    setSpeaking(false)
  }, [cleanupAudio])

  const playBlob = useCallback(async (blob, id) => {
    if (runRef.current !== id || mutedRef.current || !blob || blob.size === 0) {
      if (runRef.current === id) setSpeaking(false)
      return
    }

    const url = URL.createObjectURL(blob)
    blobUrlRef.current = url
    const audio = new Audio(url)
    audioRef.current = audio

    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (Ctx) {
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
          audioCtxRef.current = new Ctx()
        }
        const ctx = audioCtxRef.current
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {})
        }
        const src = ctx.createMediaElementSource(audio)
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 256
        src.connect(analyser)
        analyser.connect(ctx.destination)
        analyserRef.current = analyser
        freqDataRef.current = new Uint8Array(analyser.frequencyBinCount)
      }
    } catch {
      // If Web Audio graph fails, plain <audio> playback still works
      analyserRef.current = null
      freqDataRef.current = null
    }

    const finish = () => {
      if (runRef.current !== id) return
      cleanupAudio()
      setSpeaking(false)
    }

    audio.onended = finish
    audio.onerror = () => {
      if (runRef.current !== id) return
      setError('Could not play ElevenLabs audio stream.')
      finish()
    }

    setSpeaking(true)
    try {
      await audio.play()
      pendingAudioRef.current = null
      setCanReplayAudio(false)
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        pendingAudioRef.current = blob
        setCanReplayAudio(true)
        setError('Browser blocked automatic playback. Click Play AI voice.')
      } else {
        setError(err?.message || 'Could not play ElevenLabs audio stream.')
      }
      finish()
    }
  }, [cleanupAudio])

  const playPendingAudio = useCallback(async () => {
    const blob = pendingAudioRef.current
    if (!blob || mutedRef.current) return
    runRef.current++
    cleanupAudio()
    const id = runRef.current
    setError('')
    setCanReplayAudio(false)
    setSpeaking(true)
    await playBlob(blob, id)
  }, [cleanupAudio, playBlob])

  const speak = useCallback(async (text, opts = {}) => {
    stop()
    const clean = String(text || '').trim()
    if (!clean || mutedRef.current) return
    const id = runRef.current
    setError('')
    const controller = new AbortController()
    abortRef.current = controller
    setSpeaking(true)
    try {
      const blob = await synthesizeSpeech(clean, {
        voiceId: opts.voiceId || null,
        modelId: opts.modelId || null,
        signal: controller.signal,
      })
      if (runRef.current !== id || mutedRef.current) {
        if (runRef.current === id) setSpeaking(false)
        return
      }
      await playBlob(blob, id)
    } catch (err) {
      if (err?.name === 'AbortError' || runRef.current !== id) return
      setError(err?.message || 'ElevenLabs TTS unavailable.')
      cleanupAudio()
      setSpeaking(false)
    }
  }, [cleanupAudio, playBlob, stop])

  const speakAudioBase64 = useCallback(async (base64, fallbackText = '') => {
    stop()
    if (mutedRef.current) return
    const id = runRef.current
    setError('')
    if (base64) {
      try {
        const blob = base64ToBlob(base64, 'audio/mpeg')
        await playBlob(blob, id)
        return
      } catch {
        // fall through to /voice/tts if base64 decode fails
      }
    }
    if (fallbackText) {
      await speak(fallbackText)
    }
  }, [playBlob, speak, stop])

  const setMuted = useCallback((m) => {
    mutedRef.current = m
    setMutedState(m)
    if (m) stop()
  }, [stop])

  useEffect(() => {
    return () => {
      stop()
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {})
      }
    }
  }, [stop])

  return {
    speaking,
    muted,
    setMuted,
    speak,
    speakAudioBase64,
    playPendingAudio,
    canReplayAudio,
    stop,
    getLevel,
    error,
  }
}
