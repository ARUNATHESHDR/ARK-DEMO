import { useRef } from 'react'
import CodeModeMetrics from '../components/CodeModeMetrics.jsx'
import usePond from '../hooks/usePond.js'

export default function CodeMode() {
  const pond = useRef(null)
  usePond(pond)

  return (
    <section className="pond pg" ref={pond}>
      <div className="pg-in" style={{ maxWidth: '1400px', width: '100%', margin: '0 auto' }}>
        <header className="pg-head">
          <h1 className="px sm" style={{ color: '#111' }}>CODE MODE</h1>
          <a href="#progress" className="pbtn ghost" style={{ textDecoration: 'none', fontSize: '12px', padding: '6px 12px' }}>
            ← Back to Your Climb
          </a>
        </header>
        <CodeModeMetrics />
      </div>
    </section>
  )
}
