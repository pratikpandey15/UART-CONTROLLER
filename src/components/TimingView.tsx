import { useMemo, useState } from 'react';
import { COMMON_BAUDS, COMMON_CLOCKS_MHZ, computeBaudTiming } from '../sim/baudMath';

export function TimingView() {
  const [clkMhz, setClkMhz] = useState<number>(50);
  const [oversample, setOversample] = useState<number>(16);
  const [dataBits, setDataBits] = useState<number>(8);
  const [parityEnabled, setParityEnabled] = useState<boolean>(false);
  const [stopBits, setStopBits] = useState<number>(1);

  const clkHz = Math.round(clkMhz * 1_000_000);

  const rows = useMemo(
    () =>
      COMMON_BAUDS.map((baud) =>
        computeBaudTiming(clkHz, baud, oversample, dataBits, parityEnabled, stopBits)
      ),
    [clkHz, oversample, dataBits, parityEnabled, stopBits]
  );

  const maxChartErr = 4.0;

  return (
    <div className="space-y-8 pb-12">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-semibold text-slate-900">Baud Rate Timing Calculator</h1>
        <p className="text-sm text-slate-600 mt-1">
          Evaluates the exact rounded divider formula used in <span className="font-mono text-slate-800">rtl/baud_generator.v</span> across common FPGA clocks and baud rates.
        </p>
      </div>

      {/* Controls */}
      <div className="bg-white border border-slate-200 rounded-md p-5 grid grid-cols-1 md:grid-cols-4 gap-5 items-end">
        <div className="md:col-span-2 space-y-2">
          <label htmlFor="clk-mhz" className="text-xs font-medium text-slate-700 block">
            System Clock Frequency (MHz)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="clk-mhz"
              type="number"
              min="1"
              max="500"
              step="0.5"
              value={clkMhz}
              onChange={(e) => setClkMhz(Math.max(0.5, Number(e.target.value) || 50))}
              className="w-28 px-3 py-1.5 text-sm font-mono tabular-nums bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
            />
            <div className="flex flex-wrap gap-1.5">
              {COMMON_CLOCKS_MHZ.map((m) => (
                <button
                  key={m}
                  onClick={() => setClkMhz(m)}
                  className={`px-2.5 py-1.5 text-xs font-mono rounded transition-colors cursor-pointer whitespace-nowrap ${
                    clkMhz === m
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {m} MHz
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-slate-700 block mb-2">Oversampling</label>
          <select
            value={oversample}
            onChange={(e) => setOversample(Number(e.target.value))}
            className="w-full px-3 py-1.5 text-sm font-mono bg-slate-50 border border-slate-300 rounded-md"
          >
            <option value={8}>8× (min)</option>
            <option value={16}>16× (default)</option>
            <option value={32}>32×</option>
          </select>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex-1">
            <label className="text-xs font-medium text-slate-700 block mb-2">Frame</label>
            <select
              value={`${dataBits}-${parityEnabled ? 1 : 0}-${stopBits}`}
              onChange={(e) => {
                const [d, p, s] = e.target.value.split('-').map(Number);
                setDataBits(d);
                setParityEnabled(p === 1);
                setStopBits(s);
              }}
              className="w-full px-3 py-1.5 text-sm font-mono bg-slate-50 border border-slate-300 rounded-md"
            >
              <option value="8-0-1">8N1 (10b)</option>
              <option value="8-1-1">8E1 (11b)</option>
              <option value="8-1-2">8E2 (12b)</option>
              <option value="7-1-1">7E1 (10b)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Formula summary */}
      <div className="bg-slate-50 border border-slate-200 rounded-md px-5 py-3.5 text-xs font-mono text-slate-700 flex flex-wrap items-center gap-x-6 gap-y-2">
        <span>SAMPLE_DIV = floor((CLK_FREQ_HZ + BAUD × {oversample} / 2) / (BAUD × {oversample}))</span>
        <span aria-hidden="true" className="text-slate-300">·</span>
        <span>actual_baud = CLK_FREQ_HZ / (SAMPLE_DIV × {oversample})</span>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-3 px-4 font-medium text-right">Target Baud</th>
                <th className="py-3 px-4 font-medium text-right">Exact Ratio</th>
                <th className="py-3 px-4 font-medium text-right">SAMPLE_DIV</th>
                <th className="py-3 px-4 font-medium text-right">Counter Width</th>
                <th className="py-3 px-4 font-medium text-right">Actual Baud</th>
                <th className="py-3 px-4 font-medium text-right">Baud Error</th>
                <th className="py-3 px-4 font-medium text-right">Stop-Mid Drift</th>
                <th className="py-3 px-4 font-medium">Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {rows.map((r) => (
                <tr key={r.targetBaud} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 text-right font-semibold text-slate-900">{r.targetBaud.toLocaleString()}</td>
                  <td className="py-2.5 px-4 text-right text-slate-600">{r.exactRatio.toFixed(3)}</td>
                  <td className="py-2.5 px-4 text-right text-slate-900">{r.sampleDiv}</td>
                  <td className="py-2.5 px-4 text-right text-slate-600">{r.counterWidth} bits</td>
                  <td className="py-2.5 px-4 text-right text-slate-800">{r.actualBaud.toFixed(1)}</td>
                  <td
                    className={`py-2.5 px-4 text-right font-medium ${
                      r.status === 'ok'
                        ? 'text-emerald-700'
                        : r.status === 'warn'
                        ? 'text-amber-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {r.errorPct >= 0 ? '+' : ''}
                    {r.errorPct.toFixed(3)}%
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-600">{r.stopMidDriftPct.toFixed(2)}% bit</td>
                  <td className="py-2.5 px-4 font-sans">
                    <span
                      className={
                        r.status === 'ok'
                          ? 'text-emerald-700 font-medium'
                          : r.status === 'warn'
                          ? 'text-amber-700 font-medium'
                          : 'text-rose-700 font-medium'
                      }
                    >
                      {r.status === 'ok' ? 'Safe' : r.status === 'warn' ? 'Marginal' : 'Out of Range'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Horizontal Error % Bar Chart */}
      <div className="bg-white border border-slate-200 rounded-md p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Absolute Baud Error (%) vs. ±1.5% Per-Endpoint Budget
          </h2>
          <span className="text-xs font-mono text-slate-500">Scale: 0% to {maxChartErr.toFixed(1)}%</span>
        </div>

        <div className="space-y-2.5">
          {rows.map((r) => {
            const absErr = Math.abs(r.errorPct);
            const pct = Math.min(100, (absErr / maxChartErr) * 100);
            const barColor =
              r.status === 'ok' ? 'bg-emerald-600' : r.status === 'warn' ? 'bg-amber-500' : 'bg-rose-600';
            return (
              <div key={r.targetBaud} className="grid grid-cols-[76px_1fr_76px] gap-3 items-center text-xs font-mono tabular-nums">
                <span className="text-slate-700 text-right">{r.targetBaud}</span>
                <div className="relative h-5 bg-slate-100 rounded overflow-hidden">
                  {/* 1.5% guideline */}
                  <div
                    className="absolute top-0 bottom-0 w-px bg-slate-400 border-r border-dashed border-slate-500 z-10"
                    style={{ left: `${(1.5 / maxChartErr) * 100}%` }}
                  />
                  <div className={`h-full ${barColor} transition-all duration-200`} style={{ width: `${Math.max(0.8, pct)}%` }} />
                </div>
                <span className="text-slate-600">{absErr.toFixed(3)}%</span>
              </div>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-500">
          Vertical dashed line indicates 1.5% absolute error per endpoint (3.0% combined TX + RX mismatch budget for 10-bit 8N1 frames).
        </p>
      </div>
    </div>
  );
}
