import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { fetchVoiceStatus, voiceNavigateAudio, voiceNavigateText } from './api.js'
import useSpeech from './hooks/useSpeech.js'

const VoiceContext = createContext(null)
export const NAV_SEED_KEY = 'ark_nav_seed'

export function VoiceProvider({ children, onNavigate }) {
  const speech = useSpeech()
  const [voiceStatus, setVoiceStatus] = useState({ configured: true, provider: 'elevenlabs' })
  const [navToast, setNavToast] = useState('')

  useEffect(() => {
    fetchVoiceStatus().then(setVoiceStatus).catch(() => {})
  }, [])

  const applyNavigation = useCallback(async (res) => {
    if (!res?.route) return res
    if (res.params && Object.keys(res.params).length > 0) {
      try {
        sessionStorage.setItem(NAV_SEED_KEY, JSON.stringify({ ...res.params, at: Date.now() }))
      } catch {
        // ignore storage errors
      }
    }
    if (res.reply) {
      setNavToast(res.reply)
      setTimeout(() => setNavToast((cur) => (cur === res.reply ? '' : cur)), 3200)
    }
    onNavigate?.(res.route)
    if (!speech.muted && res.route !== 'interview') {
      if (res.audio_base64) {
        await speech.speakAudioBase64(res.audio_base64, res.reply)
      } else if (res.reply) {
        await speech.speak(res.reply)
      }
    }
    return res
  }, [onNavigate, speech])

  const routeByText = useCallback(async (text) => {
    const res = await voiceNavigateText(text, !speech.muted)
    return applyNavigation(res)
  }, [applyNavigation, speech.muted])

  const routeByAudio = useCallback(async (blob, filename = 'nav.webm') => {
    const res = await voiceNavigateAudio(blob, filename, !speech.muted)
    return applyNavigation(res)
  }, [applyNavigation, speech.muted])

  return (
    <VoiceContext.Provider
      value={{
        ...speech,
        voiceStatus,
        navToast,
        setNavToast,
        routeByText,
        routeByAudio,
      }}
    >
      {children}
      {navToast && (
        <div className="voice-toast" role="status" aria-live="polite">
          {navToast}
        </div>
      )}
    </VoiceContext.Provider>
  )
}

export function useVoice() {
  const ctx = useContext(VoiceContext)
  if (!ctx) throw new Error('useVoice must be used inside VoiceProvider')
  return ctx
}
