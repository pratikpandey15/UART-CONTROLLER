import { useMemo, useState } from 'react';
import { Check, Copy, Play } from 'lucide-react';
import { runFullBehavioralVerification, VerificationCase } from '../sim/verificationSuite';

const CLI_COMMANDS = [
  {
    title: '1. Run All Testbenches (Icarus Verilog)',
    cmd: `cd UART-CONTROLLER
chmod +x simulation/run_simulation.sh
./simulation/run_simulation.sh`,
  },
  {
    title: '2. Compile & Simulate Top Loopback Manually',
    cmd: `mkdir -p waveforms simulation/build
iverilog -g2001 -Wall -Irtl -o simulation/build/uart_top_tb.vvp \\
  rtl/baud_generator.v rtl/uart_rx_sync.v rtl/uart_tx.v \\
  rtl/uart_rx.v rtl/uart_fifo.v rtl/uart_top.v testbench/uart_top_tb.v
vvp simulation/build/uart_top_tb.vvp`,
  },
  {
    title: '3. Inspect Waveforms in GTKWave',
    cmd: `gtkwave waveforms/uart_top_tb.vcd`,
  },
  {
    title: '4. Synthesizability & Latch Check (Yosys)',
    cmd: `yosys -s synthesis/synth.ys`,
  },
];

export function VerificationView() {
  const [runCount, setRunCount] = useState(0);
  const [filter, setFilter] = useState<'All' | VerificationCase['suite']>('All');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const summary = useMemo(() => {
    void runCount;
    return runFullBehavioralVerification();
  }, [runCount]);

  const filtered = filter === 'All' ? summary.cases : summary.cases.filter((c) => c.suite === filter);

  const copyText = (text: string, idx: number) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1500);
  };

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Self-Checking Verification Suite</h1>
          <p className="text-sm text-slate-600 mt-1">
            Executes deterministic assertions on the cycle-accurate TypeScript twin of the RTL modules.
            Run the Icarus Verilog testbenches locally for native RTL sign-off.
          </p>
        </div>
        <button
          onClick={() => setRunCount((c) => c + 1)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="w-4 h-4" />
          Re-run Suite
        </button>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 bg-white border border-slate-200 rounded-md p-5">
        <div>
          <div className="text-xs text-slate-500">Behavioral Tests Passed</div>
          <div className="text-2xl font-mono font-semibold text-emerald-700 tabular-nums mt-1">
            {summary.passed}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Behavioral Tests Failed</div>
          <div className="text-2xl font-mono font-semibold text-slate-900 tabular-nums mt-1">
            {summary.failed}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Total Assertions</div>
          <div className="text-2xl font-mono font-semibold text-slate-900 tabular-nums mt-1">
            {summary.cases.length}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Runtime (In-Browser Twin)</div>
          <div className="text-2xl font-mono font-semibold text-slate-900 tabular-nums mt-1">
            {summary.durationMs.toFixed(1)} <span className="text-xs font-normal text-slate-500">ms</span>
          </div>
        </div>
      </div>

      {/* Test results table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(['All', 'TX', 'RX', 'Loopback', 'Baud'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setFilter(tab)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  filter === tab ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500">
            Showing {filtered.length} of {summary.cases.length} checks
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2.5 px-4 font-medium">Result</th>
                <th className="py-2.5 px-4 font-medium">Suite</th>
                <th className="py-2.5 px-4 font-medium">Test Case</th>
                <th className="py-2.5 px-4 font-medium">Observed Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-mono font-semibold whitespace-nowrap">
                    <span className={c.passed ? 'text-emerald-700' : 'text-rose-700'}>
                      {c.passed ? 'PASS' : 'FAIL'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">{c.suite}</td>
                  <td className="py-2.5 px-4 text-slate-900 font-medium">{c.name}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600 tabular-nums">{c.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Native Icarus Verilog / GTKWave / Yosys Commands */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Native EDA Verification Commands</h2>
          <p className="text-sm text-slate-600 mt-1">
            Icarus Verilog, GTKWave, and Yosys are not pre-installed in this container. After downloading the repository, run these commands locally to verify the Verilog-2001 RTL and generate real synthesis resource counts.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {CLI_COMMANDS.map((item, idx) => (
            <div key={item.title} className="bg-white border border-slate-200 rounded-md overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200">
                <span className="text-xs font-medium text-slate-700">{item.title}</span>
                <button
                  onClick={() => copyText(item.cmd, idx)}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  {copiedIdx === idx ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedIdx === idx ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-4 text-xs font-mono text-slate-800 overflow-x-auto thin-scroll leading-relaxed bg-[#FFFFFF]">
                {item.cmd}
              </pre>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
