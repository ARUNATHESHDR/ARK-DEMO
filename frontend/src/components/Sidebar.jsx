import { Mountain, FileText, Mic, TrendingUp, BookOpen, Trophy, Archive, History, User, Briefcase, ClipboardCheck, Activity, GitCommitHorizontal } from 'lucide-react'
import Orb from './Orb.jsx'
import useListen from '../hooks/useListen.js'
import { useVoice } from '../voice.jsx'

const items = [
  ['home', Mountain, 'Base camp'],
  ['resume', FileText, 'Resume tailor'],
  ['jobs', Briefcase, 'Job discovery'],
  ['applications', ClipboardCheck, 'Applications'],
  ['vault', Archive, 'Tailored vault'],
  ['interview', Mic, 'Mock interview'],
  ['interviews', History, 'Interview history'],
  ['progress', TrendingUp, 'Progress'],
  ['courses', BookOpen, 'Courses'],
  ['hackathons', Trophy, 'Hackathons'],
  ['observability', Activity, 'Observability'],
  ['whackiest', GitCommitHorizontal, 'wHACKiest'],
]

export default function Sidebar({ page }) {
  const { speaking, stop: stopSpeech, getLevel: getSpeechLevel, routeByAudio, setNavToast } = useVoice()

  const showToast = (msg) => {
    setNavToast(msg)
    setTimeout(() => setNavToast((cur) => (cur === msg ? '' : cur)), 3500)
  }

  const { supported, listening, transcribing, start, stop: stopListen, getLevel: getMicLevel } = useListen({
    onAudio: async (blob, filename) => {
      try {
        await routeByAudio(blob, filename)
      } catch (err) {
        showToast(err?.message || 'Voice navigation failed.')
      }
    },
    onError: (code, msg) => {
      if (code === 'not-allowed') showToast('Microphone blocked. Allow mic access to use voice navigation.')
      else if (code === 'no-mic') showToast('No microphone detected.')
      else showToast(msg || 'Voice navigation error.')
    },
  })

  const toggleVoiceNav = () => {
    if (listening) {
      stopListen()
      return
    }
    if (transcribing) return
    if (!supported) {
      showToast('Microphone recording is not supported in this browser.')
      return
    }
    stopSpeech()
    start()
  }

  const orbState = listening ? 'listening' : speaking ? 'talking' : 'idle'
  const orbTitle = listening
    ? 'Listening… tap to navigate'
    : transcribing
    ? 'Transcribing with ElevenLabs…'
    : 'Voice navigation (ElevenLabs)'

  return (
    <nav className="rail" aria-label="Main">
      <div className="rtop">
        <a href="#home" className="logo" aria-label="Ark" title="Ark">
          <span />
        </a>
        {items.map(([id, Icon, label]) => (
          <a
            key={id}
            href={'#' + id}
            className={'rb' + (page === id ? ' on' : '')}
            aria-label={label}
            title={label}
          >
            <Icon size={16} />
          </a>
        ))}
      </div>
      <span className="grow" />
      <a
        href="#login"
        className={'rb' + (page === 'login' ? ' on' : '')}
        aria-label="Profile"
        title="Profile"
      >
        <User size={24} />
      </a>
      <button
        type="button"
        className="orbtn rail-orb"
        onClick={toggleVoiceNav}
        disabled={transcribing}
        aria-label={orbTitle}
        title={orbTitle}
      >
        <Orb
          size={26}
          state={orbState}
          palette={listening ? 'koi' : 'blue'}
          getLevel={listening ? getMicLevel : getSpeechLevel}
        />
      </button>
    </nav>
  )
}
