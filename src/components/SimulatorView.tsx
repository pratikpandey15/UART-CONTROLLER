import { useMemo, useState } from 'react';
import { Download, Play, RotateCcw } from 'lucide-react';
import { ParityMode, runUartLoopbackSim, UartSimConfig } from '../sim/uartEngine';
import { exportToVcd } from '../sim/vcdExporter';
import { triggerDownload } from '../utils/zipBuilder';
import { WaveformViewer } from './WaveformViewer';

function parsePayload(input: string, dataBits: number): number[] {
  const mask = (1 << dataBits) - 1;
  const trimmed = input.trim();
  if (!trimmed) return [0x55];

  // If input looks like hex bytes (e.g. "0xA5, 0x55" or "A5 55")
  if (/^(0x[0-9a-fA-F]+[\s,;]*)+$/.test(trimmed)) {
    return trimmed
      .split(/[\s,;]+/)
      .filter(Boolean)
      .slice(0, 8)
      .map((tok) => parseInt(tok, 16) & mask);
  }

  // Otherwise encode ASCII characters
  return trimmed
    .slice(0, 8)
    .split('')
    .map((ch) => ch.charCodeAt(0) & mask);
}

function fmtHex(v: number, bits: number): string {
  return `0x${v.toString(16).toUpperCase().padStart(bits > 4 ? 2 : 1, '0')}`;
}

export function SimulatorView() {
  const [payloadText, setPayloadText] = useState('0xA5, 0x53');
  const [dataBits, setDataBits] = useState<5 | 6 | 7 | 8>(8);
  const [parityMode, setParityMode] = useState<ParityMode>(1);
  const [stopBits, setStopBits] = useState<1 | 2>(1);
  const [baudRate, setBaudRate] = useState<number>(115200);
  const [backToBack, setBackToBack] = useState<boolean>(true);

  const [flipParity, setFlipParity] = useState<boolean>(false);
  const [badStop, setBadStop] = useState<boolean>(false);
  const [injectGlitch, setInjectGlitch] = useState<boolean>(false);
  const [midReset, setMidReset] = useState<boolean>(false);
  const [runKey, setRunKey] = useState<number>(0);

  const txQueue = useMemo(() => parsePayload(payloadText, dataBits), [payloadText, dataBits]);

  const simConfig: UartSimConfig = useMemo(
    () => ({
      clkFreqHz: 50_000_000,
      baudRate,
      dataBits,
      parityMode,
      stopBits,
      oversample: 16,
      syncStages: 2,
      simSampleDivOverride: 1, // Exact 16 sample ticks per bit for readable waveforms
    }),
    [baudRate, dataBits, parityMode, stopBits]
  );

  const sim = useMemo(() => {
    void runKey;
    return runUartLoopbackSim(
      txQueue,
      simConfig,
      {
        flipParityOnFrameIndex: flipParity && parityMode !== 0 ? 0 : undefined,
        forceBadStopOnFrameIndex: badStop ? 0 : undefined,
        injectGlitchAtSample: injectGlitch ? 5 : undefined,
        assertResetAtSample: midReset ? 56 : undefined,
      },
      {
        backToBack,
        idleLeadTicks: injectGlitch ? 30 : 6,
        idleTailTicks: 10,
      }
    );
  }, [txQueue, simConfig, flipParity, parityMode, badStop, injectGlitch, midReset, backToBack, runKey]);

  const frame0Segments = useMemo(
    () => sim.txSegments.filter((seg) => seg.frameIndex === 0),
    [sim.txSegments]
  );

  const handleExportVcd = () => {
    const vcd = exportToVcd(sim, simConfig);
    triggerDownload(new Blob([vcd], { type: 'text/plain;charset=utf-8' }), 'uart_loopback_sim.vcd');
  };

  const resetFaults = () => {
    setFlipParity(false);
    setBadStop(false);
    setInjectGlitch(false);
    setMidReset(false);
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Loopback Simulator & Waveform Analyzer</h1>
          <p className="text-sm text-slate-600 mt-1">
            Cycle-accurate behavioral model of <span className="font-mono text-slate-800">uart_tx</span>, <span className="font-mono text-slate-800">uart_rx_sync</span>, and <span className="font-mono text-slate-800">uart_rx</span> with live fault injection.
          </p>
        </div>
        <button
          onClick={handleExportVcd}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Export VCD (GTKWave)
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[310px_1fr] gap-6 items-start">
        {/* Left parameter & stimulus rail */}
        <aside className="bg-white border border-slate-200 rounded-md p-5 space-y-5">
          <div className="space-y-2">
            <label htmlFor="tx-payload" className="text-xs font-medium text-slate-700 block">
              TX Payload (ASCII or 0x Hex bytes)
            </label>
            <input
              id="tx-payload"
              type="text"
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB]"
              placeholder="e.g. 0xA5, 0x53 or UART"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[
                { label: '0xA5, 0x53', value: '0xA5, 0x53' },
                { label: '"UART"', value: 'UART' },
                { label: '0x00, 0xFF', value: '0x00, 0xFF' },
                { label: '0x55', value: '0x55' },
              ].map((p) => (
                <button
                  key={p.label}
                  onClick={() => setPayloadText(p.value)}
                  className="px-2 py-1 text-[11px] font-mono text-slate-600 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer whitespace-nowrap"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-slate-100">
            <div className="text-xs font-medium text-slate-700">Frame Configuration</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-slate-500 block mb-1">Data Bits</label>
                <select
                  value={dataBits}
                  onChange={(e) => setDataBits(Number(e.target.value) as 5 | 6 | 7 | 8)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono bg-slate-50 border border-slate-300 rounded-md"
                >
                  {[5, 6, 7, 8].map((b) => (
                    <option key={b} value={b}>{b} bits</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-500 block mb-1">Stop Bits</label>
                <select
                  value={stopBits}
                  onChange={(e) => setStopBits(Number(e.target.value) as 1 | 2)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono bg-slate-50 border border-slate-300 rounded-md"
                >
                  <option value={1}>1 bit</option>
                  <option value={2}>2 bits</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-[11px] text-slate-500 block mb-1">Parity Mode</label>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-md">
                {[
                  { label: 'None', value: 0 as ParityMode },
                  { label: 'Even', value: 1 as ParityMode },
                  { label: 'Odd', value: 2 as ParityMode },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setParityMode(opt.value)}
                    className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      parityMode === opt.value
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-[11px] text-slate-500 block mb-1">Baud Preset (VCD metadata)</label>
              <select
                value={baudRate}
                onChange={(e) => setBaudRate(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-sm font-mono bg-slate-50 border border-slate-300 rounded-md"
              >
                {[9600, 19200, 38400, 57600, 115200].map((b) => (
                  <option key={b} value={b}>{b} bps</option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={backToBack}
                onChange={(e) => setBackToBack(e.target.checked)}
                className="accent-[#2563EB]"
              />
              Back-to-back zero-bubble frames
            </label>
          </div>

          <div className="space-y-2.5 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">Fault Injection (Frame 0)</span>
              <button onClick={resetFaults} className="text-[11px] text-[#2563EB] hover:underline cursor-pointer">
                Clear
              </button>
            </div>
            <label className={`flex items-center gap-2 text-xs ${parityMode === 0 ? 'text-slate-400' : 'text-slate-700 cursor-pointer'}`}>
              <input
                type="checkbox"
                disabled={parityMode === 0}
                checked={flipParity && parityMode !== 0}
                onChange={(e) => setFlipParity(e.target.checked)}
                className="accent-[#2563EB]"
              />
              Flip parity bit on wire
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={badStop}
                onChange={(e) => setBadStop(e.target.checked)}
                className="accent-[#2563EB]"
              />
              Force bad stop bit (framing error)
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={injectGlitch}
                onChange={(e) => setInjectGlitch(e.target.checked)}
                className="accent-[#2563EB]"
              />
              Inject 2-tick RX start glitch
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={midReset}
                onChange={(e) => setMidReset(e.target.checked)}
                className="accent-[#2563EB]"
              />
              Assert synchronous rst mid-frame
            </label>
          </div>

          <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
            <button
              onClick={() => setRunKey((k) => k + 1)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              Re-simulate
            </button>
            <button
              onClick={() => {
                setPayloadText('0xA5, 0x53');
                setDataBits(8);
                setParityMode(1);
                setStopBits(1);
                setBackToBack(true);
                resetFaults();
              }}
              className="p-2 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
              aria-label="Reset parameters"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </aside>

        {/* Right waveform & decoded table stage */}
        <div className="space-y-5 min-w-0">
          {/* Serial Frame Bit-Field Strip */}
          <div className="bg-white border border-slate-200 rounded-md p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-900">
                Frame 0 Serial Format ({dataBits}{parityMode === 0 ? 'N' : parityMode === 1 ? 'E' : 'O'}{stopBits}, LSB-first)
              </span>
              <span className="font-mono text-slate-500 tabular-nums">
                Payload: {fmtHex(txQueue[0] ?? 0, dataBits)} · {frame0Segments.length} bits transmitted
              </span>
            </div>

            {frame0Segments.length > 0 ? (
              <div className="flex overflow-x-auto thin-scroll pb-1 gap-1">
                {frame0Segments.map((seg, i) => {
                  const tone =
                    seg.kind === 'error'
                      ? 'bg-rose-50 border-rose-300 text-rose-800'
                      : seg.kind === 'start'
                      ? 'bg-blue-50 border-blue-200 text-blue-800'
                      : seg.kind === 'parity'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : seg.kind === 'stop'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-slate-50 border-slate-200 text-slate-800';
                  return (
                    <div
                      key={i}
                      className={`min-w-[54px] flex-1 border rounded px-2 py-2 text-center font-mono ${tone}`}
                    >
                      <div className="text-[10px] opacity-75">{seg.label}</div>
                      <div className="text-sm font-semibold tabular-nums mt-0.5">{seg.bitValue}</div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-2">No frame completed (aborted by reset).</p>
            )}
          </div>

          {/* Interactive GTKWave Waveform Canvas */}
          <WaveformViewer sim={sim} />

          {/* Decoded RX Results Table */}
          <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Decoded Loopback Output</h2>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {sim.rxEvents.length} / {txQueue.length} frames received
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Frame</th>
                    <th className="py-2.5 px-4 font-medium">TX Expected</th>
                    <th className="py-2.5 px-4 font-medium">RX Decoded</th>
                    <th className="py-2.5 px-4 font-medium">ASCII</th>
                    <th className="py-2.5 px-4 font-medium">RX Cycle</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {sim.rxEvents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 px-4 text-center text-slate-500 font-sans">
                        No frames emitted. If mid-frame reset was enabled, reception was aborted cleanly.
                      </td>
                    </tr>
                  ) : (
                    sim.rxEvents.map((ev, i) => {
                      const exp = txQueue[i];
                      const dataMatch = exp === ev.data;
                      const ascii = ev.data >= 32 && ev.data <= 126 ? `'${String.fromCharCode(ev.data)}'` : '—';
                      return (
                        <tr key={i} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 text-slate-500">#{i}</td>
                          <td className="py-2.5 px-4 text-slate-800">{exp !== undefined ? fmtHex(exp, dataBits) : '—'}</td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">{fmtHex(ev.data, dataBits)}</td>
                          <td className="py-2.5 px-4 text-slate-600">{ascii}</td>
                          <td className="py-2.5 px-4 text-slate-600">{ev.cycle}</td>
                          <td className="py-2.5 px-4 font-sans">
                            {ev.parityError ? (
                              <span className="text-rose-700 font-medium">Parity Error</span>
                            ) : ev.framingError ? (
                              <span className="text-rose-700 font-medium">Framing Error</span>
                            ) : dataMatch ? (
                              <span className="text-emerald-700 font-medium">Match</span>
                            ) : (
                              <span className="text-amber-700 font-medium">Mismatch</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
