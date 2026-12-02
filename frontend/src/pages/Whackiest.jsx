import { useMemo, useRef, useState } from 'react'
import { GitCommitHorizontal, Sparkles, FileText, Terminal, CheckCircle2, Layers } from 'lucide-react'
import usePond from '../hooks/usePond.js'

const PREFIXES = [
  { key: 'whack', label: 'New features', example: 'whack: add google login', color: '#2563eb' },
  { key: 'unbreak', label: 'Bug fixes', example: 'unbreak: resolve API timeout issue', color: '#dc2626' },
  { key: 'polish', label: 'UI/UX improvements', example: 'polish: improve dashboard layout', color: '#0d9488' },
  { key: 'brainwave', label: 'AI/ML implementations', example: 'brainwave: implement prediction pipeline', color: '#65a30d' },
  { key: 'experiment', label: 'Experiments and prototypes', example: 'experiment: test streaming voice router', color: '#d97706' },
  { key: 'blueprint', label: 'Architecture and refactoring', example: 'blueprint: split worker queue service', color: '#4f46e5' },
  { key: 'scribble', label: 'Documentation', example: 'scribble: update installation guide', color: '#6b7280' },
  { key: 'tune', label: 'Performance improvements', example: 'tune: cache job search embeddings', color: '#16a34a' },
  { key: 'checkpoint', label: 'Testing and validation', example: 'checkpoint: add e2e interview tests', color: '#0284c7' },
]

const SAMPLES = [
  {
    name: 'Frontend UI',
    files: 'frontend/src/pages/Landing.jsx, frontend/src/styles.css',
    diff: '+ .hero { border-radius: 22px; padding: 46px 34px; }',
  },
  {
    name: 'AI Pipeline',
    files: 'backend/agents/resume_llm.py',
    diff: '+ async def generate_tailored_bullets(prompt, model="gemini-2.5-flash"):',
  },
  {
    name: 'Bug Fix',
    files: 'backend/routes/jobs.py',
    diff: '- timeout=2\n+ timeout=15  # fix API timeout issue on slow responses',
  },
  {
    name: 'Docs Update',
    files: 'README.md, ARCHITECTURE.md',
    diff: '+ ## Quick Start\n+ Run ./start.sh to boot all services.',
  },
]

function classifyChange(files, diff) {
  const f = files.toLowerCase()
  const d = diff.toLowerCase()
  if (f.includes('.md') || f.includes('readme') || f.includes('docs/')) {
    return { prefix: 'scribble', desc: 'update project documentation' }
  }
  if (f.includes('test') || f.includes('spec')) {
    return { prefix: 'checkpoint', desc: 'add validation tests' }
  }
  if (d.includes('fix') || d.includes('bug') || d.includes('timeout') || d.includes('error')) {
    return { prefix: 'unbreak', desc: 'resolve runtime issue' }
  }
  if (f.includes('llm') || f.includes('ai') || f.includes('model') || f.includes('agent') || d.includes('gemini')) {
    return { prefix: 'brainwave', desc: 'enhance AI pipeline logic' }
  }
  if (f.includes('.css') || f.includes('components/') || f.includes('pages/')) {
    return { prefix: 'polish', desc: 'refine interface layout and styles' }
  }
  if (d.includes('cache') || d.includes('perf') || d.includes('async')) {
    return { prefix: 'tune', desc: 'optimize execution performance' }
  }
  if (f.includes('workflow') || f.includes('config') || d.includes('refactor')) {
    return { prefix: 'blueprint', desc: 'restructure project architecture' }
  }
  return { prefix: 'whack', desc: 'add new capability' }
}

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const MOCK_README_BEFORE = `# ARK-DEMO

AI-powered career & interview platform.

## Architecture
- \`backend/\` — FastAPI + SQLAlchemy
- \`frontend/\` — React + Vite
- \`codemode-worker/\` — Sandboxed code execution
- \`job_mcp/\` — Job discovery MCP server

## Recent Highlights
<!-- WHACKIEST:START -->
- Initial release of ARK-DEMO multi-service platform.
- Includes resume tailoring, mock interviews, and observability.
<!-- WHACKIEST:END -->`

export default function Whackiest() {
  const pond = useRef(null)
  usePond(pond)

  const [files, setFiles] = useState(SAMPLES[0].files)
  const [diff, setDiff] = useState(SAMPLES[0].diff)
  const [step, setStep] = useState(1) // 1: diff, 2: commit commands, 3: updated readme
  const [llmResult, setLlmResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const runSimulation = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`${API_BASE}/api/whackiest/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files, diff }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      setLlmResult(json)
      setStep(2)
    } catch (err) {
      setError(err?.message || 'Could not reach wHACKiest simulate endpoint')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="pond pg" ref={pond}>
      <div className="pg-in" style={{ maxWidth: 'none', width: '100%' }}>
        <header className="pg-head">
          <div>
            <h1 className="px sm" style={{ color: '#111' }}>WHACKIEST</h1>
            <small style={{ color: '#666' }}>
              Intelligent Commit Classification (Pre-commit Hook) &amp; Personalized README Generation (GitHub Action)
            </small>
          </div>
          <span className="pbtn ghost" style={{ fontSize: '12px', padding: '6px 12px', cursor: 'default' }}>
            <GitCommitHorizontal size={13} /> Hook + CI/CD Active
          </span>
        </header>

        <div className="pgrid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
          <div className="ask cx" style={{ padding: '16px' }}>
            <div className="between">
              <small style={{ color: '#666' }}>Commit Prefixes</small>
              <Layers size={15} />
            </div>
            <div style={{ fontSize: '28px', fontWeight: 700, marginTop: '8px' }}>
              9 <span style={{ fontSize: '13px', fontWeight: 500, opacity: 0.7 }}>categories</span>
            </div>
            <small style={{ color: '#888' }}>wHACKiest convention</small>
          </div>

          <div className="ask cx" style={{ padding: '16px' }}>
            <div className="between">
              <small style={{ color: '#666' }}>Git Hook</small>
              <GitCommitHorizontal size={15} />
            </div>
            <div style={{ fontSize: '28px', fontWeight: 700, marginTop: '8px' }}>
              AUTO
            </div>
            <small style={{ color: '#888' }}>prepare-commit-msg</small>
          </div>

          <div className="ask cx" style={{ padding: '16px' }}>
            <div className="between">
              <small style={{ color: '#666' }}>README Action</small>
              <FileText size={15} />
            </div>
            <div style={{ fontSize: '28px', fontWeight: 700, marginTop: '8px' }}>
              CI/CD
            </div>
            <small style={{ color: '#888' }}>Runs on push to main</small>
          </div>

          <div className="ask cx" style={{ padding: '16px' }}>
            <div className="between">
              <small style={{ color: '#666' }}>Fallback Mode</small>
              <CheckCircle2 size={15} color="#16a34a" />
            </div>
            <div style={{ fontSize: '28px', fontWeight: 700, marginTop: '8px', color: '#16a34a' }}>
              100%
            </div>
            <small style={{ color: '#888' }}>Offline heuristic ready</small>
          </div>

          <div className="ask cx" style={{ padding: '16px', gridColumn: 'span 2' }}>
            <div className="between" style={{ marginBottom: '12px' }}>
              <b><Sparkles size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />Git Diff</b>
              <small style={{ color: '#888' }}>Staged changes sent to LLM</small>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
              {SAMPLES.map((s) => (
                <button
                  key={s.name}
                  type="button"
                  className={files === s.files ? 'pbtn' : 'pbtn ghost'}
                  style={{ fontSize: '12px', padding: '5px 10px' }}
                  onClick={() => {
                    setFiles(s.files)
                    setDiff(s.diff)
                    setLlmResult(null)
                    setStep(1)
                    setError('')
                  }}
                >
                  {s.name}
                </button>
              ))}
            </div>

            <label style={{ display: 'block', marginBottom: '10px' }}>
              <small style={{ color: '#666' }}>Staged files</small>
              <input
                value={files}
                onChange={(e) => setFiles(e.target.value)}
                style={{
                  width: '100%',
                  marginTop: '4px',
                  padding: '8px 10px',
                  border: '1px solid #deded8',
                  borderRadius: '8px',
                  background: '#fff',
                  color: '#111',
                  fontSize: '13px',
                }}
              />
            </label>

            <label style={{ display: 'block' }}>
              <small style={{ color: '#666' }}>git diff --cached</small>
              <textarea
                value={diff}
                onChange={(e) => setDiff(e.target.value)}
                style={{
                  width: '100%',
                  minHeight: '110px',
                  marginTop: '4px',
                  padding: '8px 10px',
                  border: '1px solid #deded8',
                  borderRadius: '8px',
                  background: '#fff',
                  color: '#111',
                  fontSize: '13px',
                  resize: 'vertical',
                }}
              />
            </label>

            {step === 1 && (
              <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="pbtn"
                  style={{ fontSize: '12px', padding: '7px 14px' }}
                  onClick={runSimulation}
                  disabled={loading}
                >
                  {loading ? 'Analyzing with Gemini…' : 'Proceed →'}
                </button>
              </div>
            )}

            {step >= 2 && llmResult?.commits && (
              <div
                style={{
                  marginTop: '12px',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: '#f0ede4',
                  border: '1px solid #deded8',
                }}
              >
                <div className="between" style={{ marginBottom: '8px' }}>
                  <small style={{ color: '#666' }}>
                    Segmented Git Commit Commands ({llmResult.source})
                  </small>
                  {step === 2 && (
                    <button
                      type="button"
                      className="pbtn"
                      style={{ fontSize: '12px', padding: '5px 12px' }}
                      onClick={() => setStep(3)}
                    >
                      Proceed →
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {llmResult.commits.map((c, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '8px 10px',
                        borderRadius: '6px',
                        background: '#fff',
                        border: '1px solid #deded8',
                        fontSize: '12px',
                      }}
                    >
                      <div style={{ fontWeight: 700, color: '#111', marginBottom: '4px' }}>
                        [{c.prefix}] {c.description}
                      </div>
                      <code style={{ color: '#333', wordBreak: 'break-all' }}>{c.command}</code>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {error && <small style={{ color: '#dc2626', display: 'block', marginTop: '8px' }}>{error}</small>}
          </div>

          <div className="ask cx" style={{ padding: '16px', gridColumn: 'span 2', display: 'flex', flexDirection: 'column' }}>
            <div className="between" style={{ marginBottom: '12px' }}>
              <b><FileText size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />README.md</b>
              <small style={{ color: '#888' }}>
                {step === 3 ? 'Updated (highlighted in red)' : 'Original mock README'}
              </small>
            </div>
            <div
              style={{
                flex: 1,
                minHeight: '240px',
                padding: '12px 14px',
                borderRadius: '8px',
                background: '#fafaf8',
                border: '1px solid #deded8',
                fontSize: '12px',
                lineHeight: 1.6,
                whiteSpace: 'pre-wrap',
                overflowY: 'auto',
                color: '#111',
              }}
            >
              {MOCK_README_BEFORE.split('<!-- WHACKIEST:START -->')[0]}
              {step === 3 && llmResult?.readme_update ? (
                <div
                  style={{
                    margin: '6px 0',
                    padding: '8px 10px',
                    borderRadius: '6px',
                    background: 'rgba(220, 38, 38, 0.08)',
                    border: '1px solid rgba(220, 38, 38, 0.35)',
                    color: '#991b1b',
                  }}
                >
                  {llmResult.readme_update}
                </div>
              ) : (
                <span>
                  {'<!-- WHACKIEST:START -->' +
                    MOCK_README_BEFORE.split('<!-- WHACKIEST:START -->')[1]}
                </span>
              )}
            </div>
          </div>

          <div className="ask cx" style={{ padding: '16px', gridColumn: '1 / -1' }}>
            <b style={{ display: 'block', marginBottom: '10px' }}>wHACKiest Commit Convention</b>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(128,128,128,0.2)', opacity: 0.7 }}>
                    <th style={{ padding: '6px 8px' }}>Prefix</th>
                    <th style={{ padding: '6px 8px' }}>Purpose</th>
                    <th style={{ padding: '6px 8px' }}>Example</th>
                  </tr>
                </thead>
                <tbody>
                  {PREFIXES.map((p) => (
                    <tr key={p.key} style={{ borderBottom: '1px solid rgba(128,128,128,0.1)' }}>
                      <td style={{ padding: '6px 8px', fontWeight: 700, color: p.color }}>{p.key}</td>
                      <td style={{ padding: '6px 8px' }}>{p.label}</td>
                      <td style={{ padding: '6px 8px', opacity: 0.75 }}>{p.example}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
