import { useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { SimResult, STATE_NAMES } from '../sim/uartEngine';

interface WaveformViewerProps {
  sim: SimResult;
}

const ROW_H = 34;
const LABEL_W = 132;

interface SignalDef {
  key: string;
  label: string;
  color: string;
  type: 'bit' | 'bus' | 'tick';
  get: (s: SimResult['samples'][number]) => number;
  fmt?: (v: number) => string;
}

const SIGNALS: SignalDef[] = [
  { key: 'rst', label: 'rst', color: '#F43F5E', type: 'bit', get: (s) => s.rst },
  { key: 'sampleTick', label: 'sample_tick', color: '#38BDF8', type: 'tick', get: (s) => s.sampleTick },
  { key: 'txStart', label: 'tx_start', color: '#A78BFA', type: 'bit', get: (s) => s.txStart },
  { key: 'tx', label: 'tx (serial)', color: '#22D3EE', type: 'bit', get: (s) => s.tx },
  { key: 'txBusy', label: 'tx_busy', color: '#60A5FA', type: 'bit', get: (s) => s.txBusy },
  { key: 'txDone', label: 'tx_done', color: '#34D399', type: 'tick', get: (s) => s.txDone },
  { key: 'txState', label: 'tx_state', color: '#22D3EE', type: 'bus', get: (s) => s.txState, fmt: (v) => STATE_NAMES[v as 0 | 1 | 2 | 3 | 4] },
  { key: 'rxRaw', label: 'rx (async)', color: '#FBBF24', type: 'bit', get: (s) => s.rxRaw },
  { key: 'rxSync', label: 'rx_sync (2FF)', color: '#F59E0B', type: 'bit', get: (s) => s.rxSync },
  { key: 'rxState', label: 'rx_state', color: '#F59E0B', type: 'bus', get: (s) => s.rxState, fmt: (v) => STATE_NAMES[v as 0 | 1 | 2 | 3 | 4] },
  { key: 'rxValid', label: 'rx_valid', color: '#10B981', type: 'tick', get: (s) => s.rxValid },
  { key: 'perr', label: 'parity_error', color: '#F43F5E', type: 'tick', get: (s) => s.parityError },
  { key: 'ferr', label: 'framing_error', color: '#FB7185', type: 'tick', get: (s) => s.framingError },
];

export function WaveformViewer({ sim }: WaveformViewerProps) {
  const [pxPerCycle, setPxPerCycle] = useState<number>(4);
  const [cursorIdx, setCursorIdx] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const totalW = Math.max(600, sim.samples.length * pxPerCycle);
  const svgH = 26 + SIGNALS.length * ROW_H;

  const voteMarkers = useMemo(
    () => sim.samples.filter((s) => s.sampleVoteEvent === 1).map((s) => s.cycle),
    [sim.samples]
  );

  const cursorSample = cursorIdx !== null && cursorIdx >= 0 && cursorIdx < sim.samples.length
    ? sim.samples[cursorIdx]
    : null;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const idx = Math.floor(x / pxPerCycle);
    if (idx >= 0 && idx < sim.samples.length) {
      setCursorIdx(idx);
    }
  };

  // Generate SVG path strings cleanly per signal
  const buildBitPath = (sig: SignalDef, rowY: number) => {
    const yHi = rowY + 8;
    const yLo = rowY + ROW_H - 8;
    if (sim.samples.length === 0) return '';
    let prev = sig.get(sim.samples[0]);
    let d = `M 0 ${prev ? yHi : yLo}`;
    for (let i = 1; i < sim.samples.length; i++) {
      const val = sig.get(sim.samples[i]);
      if (val !== prev) {
        const x = i * pxPerCycle;
        d += ` H ${x} V ${val ? yHi : yLo}`;
        prev = val;
      }
    }
    d += ` H ${sim.samples.length * pxPerCycle}`;
    return d;
  };

  // Build bus state segments
  const buildBusSegments = (sig: SignalDef) => {
    const segs: Array<{ start: number; end: number; val: number }> = [];
    if (sim.samples.length === 0) return segs;
    let start = 0;
    let cur = sig.get(sim.samples[0]);
    for (let i = 1; i < sim.samples.length; i++) {
      const v = sig.get(sim.samples[i]);
      if (v !== cur) {
        segs.push({ start, end: i, val: cur });
        start = i;
        cur = v;
      }
    }
    segs.push({ start, end: sim.samples.length, val: cur });
    return segs;
  };

  const gridStep = Math.max(sim.cyclesPerBit, pxPerCycle >= 8 ? 4 : pxPerCycle >= 4 ? 16 : 32);

  return (
    <div className="bg-[#0B1120] border border-slate-800 rounded-md overflow-hidden">
      {/* Waveform toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#0F172A] border-b border-slate-800 text-xs text-slate-300">
        <div className="flex items-center gap-3 font-mono tabular-nums">
          <span>Cycles: {sim.totalCycles}</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>{sim.cyclesPerBit} ticks/bit</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="text-amber-400">◆ RX Majority Vote</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setPxPerCycle((p) => Math.max(1.5, Number((p / 1.5).toFixed(2))))}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
            Out
          </button>
          <button
            onClick={() => setPxPerCycle((p) => Math.min(16, Number((p * 1.5).toFixed(2))))}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
            In
          </button>
          <button
            onClick={() => {
              setPxPerCycle(4);
              setCursorIdx(null);
              if (scrollRef.current) scrollRef.current.scrollLeft = 0;
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            aria-label="Reset zoom"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Main split: sticky signal labels + scrollable wave canvas */}
      <div className="flex">
        {/* Left signal labels */}
        <div
          className="shrink-0 bg-[#0F172A] border-r border-slate-800 z-10"
          style={{ width: LABEL_W }}
        >
          <div className="h-[26px] border-b border-slate-800 px-3 flex items-center text-[10px] font-mono text-slate-500">
            Signal
          </div>
          {SIGNALS.map((sig) => (
            <div
              key={sig.key}
              className="px-3 flex items-center justify-between border-b border-slate-800/70 font-mono text-[11px]"
              style={{ height: ROW_H }}
            >
              <span className="text-slate-200 truncate">{sig.label}</span>
              <span className="text-[10px] tabular-nums ml-1.5" style={{ color: sig.color }}>
                {cursorSample
                  ? sig.fmt
                    ? sig.fmt(sig.get(cursorSample)).slice(0, 4)
                    : sig.get(cursorSample)
                  : ''}
              </span>
            </div>
          ))}
        </div>

        {/* Scrollable SVG trace viewport */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-x-auto thin-scroll-dark relative"
        >
          <svg
            width={totalW}
            height={svgH}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setCursorIdx(null)}
            className="block cursor-crosshair select-none"
          >
            {/* Time ruler */}
            <rect x="0" y="0" width={totalW} height="26" fill="#0F172A" />
            <line x1="0" y1="26" x2={totalW} y2="26" stroke="#1E293B" strokeWidth="1" />

            {/* Vertical grid lines & tick labels */}
            {Array.from({ length: Math.ceil(sim.samples.length / gridStep) + 1 }).map((_, idx) => {
              const cyc = idx * gridStep;
              const x = cyc * pxPerCycle;
              if (x > totalW) return null;
              return (
                <g key={cyc}>
                  <line x1={x} y1="26" x2={x} y2={svgH} stroke="#1E293B" strokeWidth="0.75" />
                  <text x={x + 4} y="16" className="font-mono text-[10px] fill-slate-400">
                    {cyc}
                  </text>
                </g>
              );
            })}

            {/* Row backgrounds & traces */}
            {SIGNALS.map((sig, rowIdx) => {
              const rowY = 26 + rowIdx * ROW_H;
              const isAlt = rowIdx % 2 === 1;
              return (
                <g key={sig.key}>
                  {isAlt && <rect x="0" y={rowY} width={totalW} height={ROW_H} fill="#0F172A" opacity="0.35" />}
                  <line x1="0" y1={rowY + ROW_H} x2={totalW} y2={rowY + ROW_H} stroke="#1E293B" strokeWidth="0.75" opacity="0.7" />

                  {sig.type === 'bus' ? (
                    buildBusSegments(sig).map((seg, i) => {
                      const x1 = seg.start * pxPerCycle;
                      const w = (seg.end - seg.start) * pxPerCycle;
                      const lbl = sig.fmt ? sig.fmt(seg.val) : String(seg.val);
                      const isActive = seg.val !== 0;
                      return (
                        <g key={i}>
                          <rect
                            x={x1 + 0.5}
                            y={rowY + 6}
                            width={Math.max(1, w - 1)}
                            height={ROW_H - 12}
                            rx="2"
                            fill={isActive ? `${sig.color}22` : '#1E293B66'}
                            stroke={isActive ? sig.color : '#334155'}
                            strokeWidth="1"
                          />
                          {w >= 32 && (
                            <text
                              x={x1 + w / 2}
                              y={rowY + ROW_H / 2 + 3.5}
                              textAnchor="middle"
                              className="font-mono text-[10px]"
                              fill={isActive ? '#F8FAFC' : '#64748B'}
                            >
                              {lbl}
                            </text>
                          )}
                        </g>
                      );
                    })
                  ) : sig.type === 'tick' ? (
                    // Render crisp vertical pulses for 1-cycle strobes so they stay visible at any zoom
                    sim.samples.map((s) =>
                      sig.get(s) === 1 ? (
                        <rect
                          key={s.cycle}
                          x={s.cycle * pxPerCycle}
                          y={rowY + 8}
                          width={Math.max(1.5, pxPerCycle * 0.85)}
                          height={ROW_H - 16}
                          fill={sig.color}
                        />
                      ) : null
                    )
                  ) : (
                    <path d={buildBitPath(sig, rowY)} fill="none" stroke={sig.color} strokeWidth="1.6" />
                  )}
                </g>
              );
            })}

            {/* Majority vote sample diamond markers on rx_sync row (index 8) */}
            {voteMarkers.map((cyc) => {
              const x = cyc * pxPerCycle + pxPerCycle / 2;
              const y = 26 + 8 * ROW_H + ROW_H / 2;
              return (
                <polygon
                  key={cyc}
                  points={`${x},${y - 5} ${x + 4},${y} ${x},${y + 5} ${x - 4},${y}`}
                  fill="#FBBF24"
                  stroke="#0B1120"
                  strokeWidth="0.75"
                />
              );
            })}

            {/* Interactive measurement cursor */}
            {cursorIdx !== null && (
              <line
                x1={cursorIdx * pxPerCycle}
                y1="0"
                x2={cursorIdx * pxPerCycle}
                y2={svgH}
                stroke="#E2E8F0"
                strokeWidth="1"
                strokeDasharray="3 2"
              />
            )}
          </svg>
        </div>
      </div>

      {/* Live cursor readout bar */}
      <div className="px-4 py-2 bg-[#0F172A] border-t border-slate-800 text-[11px] font-mono text-slate-300 flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums min-h-[34px]">
        {cursorSample ? (
          <>
            <span className="text-slate-400">Cycle {cursorSample.cycle}</span>
            <span>TX: <strong className="text-cyan-300">{STATE_NAMES[cursorSample.txState]}</strong> ({cursorSample.tx})</span>
            <span>RX: <strong className="text-amber-300">{STATE_NAMES[cursorSample.rxState]}</strong> (sync={cursorSample.rxSync}, os={cursorSample.rxOsCnt})</span>
            {cursorSample.rxValid === 1 && (
              <span className="text-emerald-400">
                rx_valid · data=0x{cursorSample.rxData.toString(16).toUpperCase().padStart(2, '0')}
                {cursorSample.parityError ? ' · PARITY_ERR' : ''}
                {cursorSample.framingError ? ' · FRAMING_ERR' : ''}
              </span>
            )}
          </>
        ) : (
          <span className="text-slate-500">Move cursor across waveform to inspect exact signal levels and RX oversample index.</span>
        )}
      </div>
    </div>
  );
}
