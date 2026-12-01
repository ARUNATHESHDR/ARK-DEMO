import { useEffect, useState } from 'react';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

export default function CodeModeMetrics() {
  const [executor, setExecutor] = useState('Code Mode executor');
  const [historicalMetrics, setHistoricalMetrics] = useState(null);
  const [benchmark, setBenchmark] = useState(null);
  const [reverseMode, setReverseMode] = useState(() => {
    try {
      const saved = localStorage.getItem('ark_use_code_mode');
      return saved === 'true';
    } catch {
      return false;
    }
  });
  const [singleResult, setSingleResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchMetrics = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/metrics/tokens`);
      if (res.ok) {
        const data = await res.json();
        setHistoricalMetrics(data);
        setExecutor(data.executor || 'Code Mode executor');
      }
    } catch {
      // ignore initial fetch error if backend is offline
    }
  };

  useEffect(() => {
    fetchMetrics();
    fetch(`${API_BASE}/api/metrics/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !reverseMode }),
    }).catch(() => {});
  }, []);

  const runBenchmark = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/metrics/benchmark`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          github_username: 'torvalds',
          leetcode_username: 'neal_wu',
          query: 'Python backend developer jobs',
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setBenchmark(data);
    } catch (err) {
      setError(err.message || 'Benchmark failed');
    } finally {
      setLoading(false);
    }
  };

  const runSingleTest = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/metrics/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          use_code_mode: !reverseMode,
          github_username: 'torvalds',
          leetcode_username: 'neal_wu',
          query: 'Python backend developer jobs',
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSingleResult(await res.json());
      await fetchMetrics();
    } catch (err) {
      setError(err.message || 'Test failed');
    } finally {
      setLoading(false);
    }
  };

  const hasBenchmark = Boolean(benchmark);
  const withoutTokens =
    benchmark?.with_code_mode?.total_tokens ??
    historicalMetrics?.summary?.avg_tokens_with_code_mode ??
    0;
  const withTokens =
    benchmark?.without_code_mode?.total_tokens ??
    historicalMetrics?.summary?.avg_tokens_without_code_mode ??
    0;
  const withoutCalls =
    benchmark?.with_code_mode?.llm_requests ??
    historicalMetrics?.summary?.avg_requests_with_code_mode ??
    null;
  const withCalls =
    benchmark?.without_code_mode?.llm_requests ??
    historicalMetrics?.summary?.avg_requests_without_code_mode ??
    null;
  const actualTokenReductionPct =
    benchmark?.token_reduction_percent ?? benchmark?.savings_percent ?? null;
  const tokenReductionPct =
    benchmark?.completed === false
      ? null
      : actualTokenReductionPct === null
        ? null
        : -actualTokenReductionPct;

  const maxTokens = Math.max(withoutTokens, withTokens, 1);
  const withoutWidth = Math.round((withoutTokens / maxTokens) * 100);
  const withWidth = Math.round((withTokens / maxTokens) * 100);
  const withBarColor = !hasBenchmark
    ? '#3b82f6'
    : tokenReductionPct < 0
      ? '#ef4444'
      : '#22c55e';
  const resultColor =
    tokenReductionPct > 0 ? '#22c55e' : tokenReductionPct < 0 ? '#ef4444' : '#9ca3af';

  return (
    <div
      style={{
        marginTop: 24,
        padding: 20,
        borderRadius: 14,
        border: '1px solid rgba(255,255,255,0.12)',
        background: 'rgba(255,255,255,0.03)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 18 }}>Code Mode — Token Comparison</h3>
          <p style={{ margin: '4px 0 0', opacity: 0.75, fontSize: 13 }}>
            Gemini-reported prompt and completion tokens. The benchmark always runs both modes; checked means profile lookups use Standard mode.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={reverseMode}
              onChange={(e) => {
                const next = e.target.checked;
                setReverseMode(next);
                try {
                  localStorage.setItem('ark_use_code_mode', String(next));
                } catch {}
                fetch(`${API_BASE}/api/metrics/toggle`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ enabled: !next }),
                }).catch(() => {});
              }}
            />
            Code Mode
          </label>
          <button
            onClick={runSingleTest}
            disabled={loading}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.08)',
              color: '#fff',
              fontWeight: 600,
              cursor: loading ? 'wait' : 'pointer',
            }}
          >
            {loading ? 'Running...' : `Test (Code Mode ${reverseMode ? 'OFF' : 'ON'})`}
          </button>
          <button
            onClick={runBenchmark}
            disabled={loading}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              background: '#f38020',
              color: '#fff',
              fontWeight: 600,
              cursor: loading ? 'wait' : 'pointer',
            }}
          >
            {loading ? 'Running Benchmark...' : 'Run Live Benchmark'}
          </button>
        </div>
      </div>

      {error && <p style={{ color: '#ff6b6b', fontSize: 13, marginTop: 10 }}>{error}</p>}

      <div style={{ marginTop: 18, display: 'grid', gap: 12 }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
            <span>
              Without Code Mode ({hasBenchmark ? 'Benchmark' : 'Average per run'})
              {withoutCalls !== null && <small style={{ opacity: 0.7 }}> · {withoutCalls} model calls</small>}
            </span>
            <strong>{withoutTokens.toLocaleString()} tokens</strong>
          </div>
          <div style={{ height: 14, borderRadius: 7, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
            <div
              style={{
                width: `${withoutWidth}%`,
                height: '100%',
                background: '#ef4444',
                transition: 'width 0.4s ease',
              }}
            />
          </div>
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
            <span>
              With Code Mode ({hasBenchmark ? benchmark.executor || executor : `${executor}, average per run`})
              {withCalls !== null && <small style={{ opacity: 0.7 }}> · {withCalls} model calls</small>}
            </span>
            <strong>{withTokens.toLocaleString()} tokens</strong>
          </div>
          <div style={{ height: 14, borderRadius: 7, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
            <div
              style={{
                width: `${withWidth}%`,
                height: '100%',
                background: withBarColor,
                transition: 'width 0.4s ease',
              }}
            />
          </div>
        </div>
      </div>

      {hasBenchmark ? (
        tokenReductionPct !== null ? (
          <>
            <div style={{ marginTop: 14, fontSize: 14, fontWeight: 600, color: resultColor }}>
              {tokenReductionPct > 0
                ? `Token reduction: ${tokenReductionPct}% saved`
                : tokenReductionPct < 0
                  ? `Token increase: ${Math.abs(tokenReductionPct)}% more`
                  : 'No token reduction in this benchmark'}
            </div>
            <small style={{ display: 'block', marginTop: 6, opacity: 0.7 }}>
              Benchmark scope: {benchmark.benchmark_scope || 'same task in both modes'}
            </small>
          </>
        ) : (
          <p style={{ marginTop: 14, fontSize: 13, color: '#ef4444' }}>
            Benchmark incomplete; no savings comparison is reported. Code Mode stopped at: {benchmark.stop_reasons?.with_code_mode || 'unknown reason'}.
          </p>
        )
      ) : (
        <p style={{ marginTop: 14, fontSize: 13, opacity: 0.75 }}>
          {historicalMetrics?.comparison_note ||
            'Historical averages can be viewed here; run the live benchmark for a same-task comparison.'}
        </p>
      )}

      {(() => {
        const history = historicalMetrics?.history || [];
        const withoutPts = history.filter((r) => !r.code_mode);
        const withPts = history.filter((r) => r.code_mode);
        const count = Math.max(withoutPts.length, withPts.length, 1);
        const maxVal = Math.max(
          ...withoutPts.map((r) => r.total_tokens || 0),
          ...withPts.map((r) => r.total_tokens || 0),
          withoutTokens || 0,
          withTokens || 0,
          100
        );
        const W = 680;
        const H = 220;
        const padL = 56;
        const padR = 20;
        const padT = 20;
        const padB = 34;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;

        const toX = (i, total) => padL + (total <= 1 ? plotW / 2 : (i / (total - 1)) * plotW);
        const toY = (val) => padT + plotH - (val / maxVal) * plotH;

        const withoutSeries = withoutPts.length ? withoutPts : [{ total_tokens: withoutTokens || 0 }];
        const withSeries = withPts.length ? withPts : [{ total_tokens: withTokens || 0 }];

        const buildPath = (arr) =>
          arr.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(i, arr.length)} ${toY(pt.total_tokens || 0)}`).join(' ');

        return (
          <div style={{ marginTop: 22, padding: 16, borderRadius: 10, border: '1px solid rgba(128,128,128,0.2)', background: 'rgba(128,128,128,0.04)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, fontSize: 12 }}>
              <strong>Token Usage Over Runs (X-Y Plot)</strong>
              <div style={{ display: 'flex', gap: 14 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <i style={{ width: 10, height: 10, borderRadius: '50%', background: '#ef4444', display: 'inline-block' }} />
                  Without Code Mode
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <i style={{ width: 10, height: 10, borderRadius: '50%', background: '#22c55e', display: 'inline-block' }} />
                  With Code Mode
                </span>
              </div>
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = padT + plotH * (1 - t);
                const label = Math.round(maxVal * t).toLocaleString();
                return (
                  <g key={t}>
                    <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="rgba(128,128,128,0.2)" strokeDasharray="3 3" />
                    <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="currentColor" opacity="0.7">
                      {label}
                    </text>
                  </g>
                );
              })}
              <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="rgba(128,128,128,0.45)" />
              <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="rgba(128,128,128,0.45)" />

              {withoutSeries.length > 1 && (
                <path d={buildPath(withoutSeries)} fill="none" stroke="#ef4444" strokeWidth="2.5" />
              )}
              {withSeries.length > 1 && (
                <path d={buildPath(withSeries)} fill="none" stroke="#22c55e" strokeWidth="2.5" />
              )}

              {withoutSeries.map((pt, i) => (
                <circle key={`wo-${i}`} cx={toX(i, withoutSeries.length)} cy={toY(pt.total_tokens || 0)} r="5" fill="#ef4444" />
              ))}
              {withSeries.map((pt, i) => (
                <circle key={`w-${i}`} cx={toX(i, withSeries.length)} cy={toY(pt.total_tokens || 0)} r="5" fill="#22c55e" />
              ))}

              <text x={padL + plotW / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="currentColor" opacity="0.75">
                Run # (1 to {count})
              </text>
            </svg>
          </div>
        );
      })()}

      {singleResult && (
        <div style={{ marginTop: 14, padding: 12, borderRadius: 8, background: 'rgba(0,0,0,0.25)', fontSize: 13 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>
            Last Test ({singleResult.usage?.code_mode ? 'Code Mode ON' : 'Code Mode OFF'}):{' '}
            {singleResult.usage?.total_tokens?.toLocaleString()} total tokens (
            {singleResult.usage?.prompt_tokens?.toLocaleString()} prompt +{' '}
            {singleResult.usage?.completion_tokens?.toLocaleString()} completion)
          </div>
          <div style={{ opacity: 0.85, whiteSpace: 'pre-wrap' }}>{singleResult.content}</div>
        </div>
      )}
    </div>
  );
}
