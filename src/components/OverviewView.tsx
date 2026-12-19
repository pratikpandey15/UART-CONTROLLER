import { useState } from 'react';
import { ArrowRight, Code2, Cpu, ShieldCheck, Activity } from 'lucide-react';

interface ModuleInfo {
  id: string;
  name: string;
  file: string;
  summary: string;
  ports: string;
  decision: string;
}

const MODULES: ModuleInfo[] = [
  {
    id: 'baud',
    name: 'baud_generator',
    file: 'rtl/baud_generator.v',
    summary: 'Emits free-running 16x sample_tick and 1x baud_tick clock-enable pulses from a rounded integer divider.',
    ports: 'clk, rst, enable -> sample_tick, baud_tick',
    decision: 'Uses synchronous clock enables instead of derived clocks so static timing stays in one clock domain with full-duplex independence.',
  },
  {
    id: 'sync',
    name: 'uart_rx_sync',
    file: 'rtl/uart_rx_sync.v',
    summary: 'Parameterized N-stage flip-flop pipeline (minimum 2) synchronizing asynchronous external RX into clk.',
    ports: 'clk, rst, rx_async -> rx_sync',
    decision: 'Resets all stages to 1 (UART mark idle) and attaches ASYNC_REG = "TRUE" so FPGA routers co-locate the FFs to maximize MTBF.',
  },
  {
    id: 'tx',
    name: 'uart_tx',
    file: 'rtl/uart_tx.v',
    summary: 'LSB-first transmitter FSM supporting 5-8 data bits, none/even/odd parity, 1-2 stop bits, and zero-bubble bursts.',
    ports: 'clk, rst, tx_en, sample_tick, tx_start, tx_data -> tx, tx_busy, tx_done',
    decision: 'Defers start-bit launch until the next sample_tick (tx_pending latch) so start bits are never shortened into runt pulses.',
  },
  {
    id: 'rx',
    name: 'uart_rx',
    file: 'rtl/uart_rx.v',
    summary: 'Falling-edge start detector with 3-sample mid-bit majority voting, parity/framing checks, and break guard.',
    ports: 'clk, rst, rx_en, sample_tick, rx_sync -> rx_data, rx_valid, parity_error, framing_error',
    decision: 'Votes at ticks 6, 7, 8 (start) and 13, 14, 15 (data/parity/stop), re-arming IDLE at N.56 bit time for back-to-back frame tolerance.',
  },
  {
    id: 'fifo',
    name: 'uart_fifo',
    file: 'rtl/uart_fifo.v',
    summary: 'Optional power-of-two synchronous FWFT FIFO enabled via USE_FIFO = 1 on uart_top.',
    ports: 'clk, rst, wr_en, wr_data, rd_en -> rd_data, full, empty, count, overflow, underflow',
    decision: 'Parameterized by ADDR_W so DEPTH = 2^ADDR_W is guaranteed at elaboration time in strict Verilog-2001 with simultaneous R/W support.',
  },
];

interface OverviewViewProps {
  onNavigate: (tab: 'simulator' | 'verification' | 'timing' | 'repository', file?: string) => void;
}

export function OverviewView({ onNavigate }: OverviewViewProps) {
  const [selectedId, setSelectedId] = useState<string>('tx');
  const active = MODULES.find((m) => m.id === selectedId) ?? MODULES[2];

  return (
    <div className="space-y-12 pb-12">
      {/* Hero section */}
      <section className="pt-4 border-b border-slate-200 pb-10">
        <div className="max-w-3xl space-y-4">
          <p className="text-xs font-mono text-slate-500 tracking-wide">
            Verilog-2001 · Single Clock Domain · 16× Oversampling · Optional FWFT FIFO
          </p>
          <h1
            className="text-3xl md:text-4xl font-semibold tracking-tight text-slate-900 leading-[1.15]"
            style={{ textWrap: 'balance' }}
          >
            Parameterized UART Controller RTL Design and Verification Workbench
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
            Complete modular hardware controller with rounded baud generation, 2-FF asynchronous input
            synchronization, 3-sample mid-bit majority voting, self-checking Verilog testbenches, and an
            interactive cycle-accurate waveform analyzer.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={() => onNavigate('simulator')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Loopback Simulator
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate('repository', 'rtl/uart_top.v')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Browse RTL Files
            </button>
          </div>
        </div>

        {/* Key architecture strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mt-10 pt-8 border-t border-slate-200">
          <div>
            <div className="text-2xl font-mono font-semibold text-slate-900 tabular-nums">7</div>
            <div className="text-xs text-slate-500 mt-1">Synthesizable RTL files</div>
          </div>
          <div>
            <div className="text-2xl font-mono font-semibold text-slate-900 tabular-nums">4</div>
            <div className="text-xs text-slate-500 mt-1">Self-checking testbenches</div>
          </div>
          <div>
            <div className="text-2xl font-mono font-semibold text-slate-900 tabular-nums">+0.469%</div>
            <div className="text-xs text-slate-500 mt-1">Baud error (50 MHz → 115200)</div>
          </div>
          <div>
            <div className="text-2xl font-mono font-semibold text-slate-900 tabular-nums">5–8 / N·E·O / 1–2</div>
            <div className="text-xs text-slate-500 mt-1">Configurable frame format</div>
          </div>
        </div>
      </section>

      {/* Interactive Block Diagram */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">01. System Block Diagram</h2>
            <p className="text-sm text-slate-600 mt-1">
              Select any block inside <span className="font-mono text-slate-800">uart_top</span> to inspect its interface and design rationale.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 items-stretch">
          <div className="bg-white border border-slate-200 rounded-md p-5 overflow-x-auto thin-scroll">
            <svg viewBox="0 0 760 320" className="w-full min-w-[600px] h-auto select-none">
              <defs>
                <marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="3.5" orient="auto">
                  <polygon points="0 0, 8 3.5, 0 7" fill="#64748B" />
                </marker>
                <marker id="arrowBlue" markerWidth="8" markerHeight="8" refX="7" refY="3.5" orient="auto">
                  <polygon points="0 0, 8 3.5, 0 7" fill="#2563EB" />
                </marker>
              </defs>

              {/* Outer uart_top boundary */}
              <rect
                x="110"
                y="18"
                width="540"
                height="284"
                rx="6"
                fill="#F8FAFC"
                stroke="#CBD5E1"
                strokeWidth="1.25"
                strokeDasharray="5 4"
              />
              <text x="126" y="38" className="font-mono text-[11px] fill-slate-500">
                uart_top (Single Synchronous clk Domain)
              </text>

              {/* External Left Labels */}
              <text x="12" y="76" className="font-mono text-[11px] fill-slate-700">clk, rst, en</text>
              <line x1="90" y1="72" x2="178" y2="72" stroke="#64748B" strokeWidth="1.25" markerEnd="url(#arrow)" />

              <text x="12" y="166" className="font-mono text-[11px] fill-slate-700">tx_data, start</text>
              <line x1="100" y1="162" x2="148" y2="162" stroke="#64748B" strokeWidth="1.25" markerEnd="url(#arrow)" />

              <text x="12" y="256" className="font-mono text-[11px] fill-slate-700">rx (async)</text>
              <line x1="82" y1="252" x2="148" y2="252" stroke="#64748B" strokeWidth="1.25" markerEnd="url(#arrow)" />

              {/* External Right Labels */}
              <line x1="560" y1="162" x2="668" y2="162" stroke="#2563EB" strokeWidth="1.5" markerEnd="url(#arrowBlue)" />
              <text x="676" y="160" className="font-mono text-[11px] fill-slate-900 font-medium">tx</text>
              <text x="676" y="174" className="font-mono text-[10px] fill-slate-500">tx_busy, done</text>

              <line x1="590" y1="252" x2="668" y2="252" stroke="#2563EB" strokeWidth="1.5" markerEnd="url(#arrowBlue)" />
              <text x="676" y="248" className="font-mono text-[11px] fill-slate-900 font-medium">rx_data, valid</text>
              <text x="676" y="262" className="font-mono text-[10px] fill-slate-500">perr, ferr</text>

              {/* sample_tick distribution bus */}
              <path d="M 380 72 L 420 72 L 420 130 L 420 220" fill="none" stroke="#2563EB" strokeWidth="1.25" strokeDasharray="3 3" />
              <line x1="420" y1="128" x2="420" y2="136" stroke="#2563EB" strokeWidth="1.25" />
              <text x="430" y="106" className="font-mono text-[10px] fill-[#2563EB]">sample_tick (16×)</text>
              <line x1="420" y1="130" x2="420" y2="132" stroke="#2563EB" />
              <line x1="420" y1="124" x2="442" y2="124" stroke="#2563EB" strokeWidth="1.25" />
              <line x1="442" y1="124" x2="442" y2="134" stroke="#2563EB" strokeWidth="1.25" markerEnd="url(#arrowBlue)" />
              <line x1="420" y1="214" x2="442" y2="214" stroke="#2563EB" strokeWidth="1.25" />
              <line x1="442" y1="214" x2="442" y2="224" stroke="#2563EB" strokeWidth="1.25" markerEnd="url(#arrowBlue)" />

              {/* Module: baud_generator */}
              <g onClick={() => setSelectedId('baud')} className="cursor-pointer">
                <rect
                  x="180"
                  y="48"
                  width="200"
                  height="52"
                  rx="4"
                  fill={selectedId === 'baud' ? '#EFF6FF' : '#FFFFFF'}
                  stroke={selectedId === 'baud' ? '#2563EB' : '#94A3B8'}
                  strokeWidth={selectedId === 'baud' ? 2 : 1}
                />
                <text x="280" y="71" textAnchor="middle" className="font-mono text-[12px] font-semibold fill-slate-900">
                  baud_generator
                </text>
                <text x="280" y="88" textAnchor="middle" className="text-[10px] fill-slate-500">
                  Rounded divider · clk-enable
                </text>
              </g>

              {/* Module: Optional TX/RX FIFO */}
              <g onClick={() => setSelectedId('fifo')} className="cursor-pointer">
                <rect
                  x="150"
                  y="136"
                  width="150"
                  height="52"
                  rx="4"
                  fill={selectedId === 'fifo' ? '#EFF6FF' : '#FFFFFF'}
                  stroke={selectedId === 'fifo' ? '#2563EB' : '#94A3B8'}
                  strokeDasharray="4 2"
                  strokeWidth={selectedId === 'fifo' ? 2 : 1}
                />
                <text x="225" y="159" textAnchor="middle" className="font-mono text-[12px] font-semibold fill-slate-900">
                  uart_fifo (opt)
                </text>
                <text x="225" y="176" textAnchor="middle" className="text-[10px] fill-slate-500">
                  USE_FIFO = 1 · FWFT
                </text>
              </g>
              <line x1="300" y1="162" x2="368" y2="162" stroke="#64748B" strokeWidth="1.25" markerEnd="url(#arrow)" />

              {/* Module: uart_tx */}
              <g onClick={() => setSelectedId('tx')} className="cursor-pointer">
                <rect
                  x="370"
                  y="136"
                  width="190"
                  height="52"
                  rx="4"
                  fill={selectedId === 'tx' ? '#EFF6FF' : '#FFFFFF'}
                  stroke={selectedId === 'tx' ? '#2563EB' : '#94A3B8'}
                  strokeWidth={selectedId === 'tx' ? 2 : 1}
                />
                <text x="465" y="159" textAnchor="middle" className="font-mono text-[12px] font-semibold fill-slate-900">
                  uart_tx
                </text>
                <text x="465" y="176" textAnchor="middle" className="text-[10px] fill-slate-500">
                  LSB-first · Parity · 1/2 Stop
                </text>
              </g>

              {/* Module: uart_rx_sync */}
              <g onClick={() => setSelectedId('sync')} className="cursor-pointer">
                <rect
                  x="150"
                  y="226"
                  width="150"
                  height="52"
                  rx="4"
                  fill={selectedId === 'sync' ? '#EFF6FF' : '#FFFFFF'}
                  stroke={selectedId === 'sync' ? '#2563EB' : '#94A3B8'}
                  strokeWidth={selectedId === 'sync' ? 2 : 1}
                />
                <text x="225" y="249" textAnchor="middle" className="font-mono text-[12px] font-semibold fill-slate-900">
                  uart_rx_sync
                </text>
                <text x="225" y="266" textAnchor="middle" className="text-[10px] fill-slate-500">
                  2-FF ASYNC_REG · rst=1
                </text>
              </g>
              <line x1="300" y1="252" x2="368" y2="252" stroke="#64748B" strokeWidth="1.25" markerEnd="url(#arrow)" />
              <text x="334" y="244" textAnchor="middle" className="font-mono text-[10px] fill-slate-500">
                rx_sync
              </text>

              {/* Module: uart_rx */}
              <g onClick={() => setSelectedId('rx')} className="cursor-pointer">
                <rect
                  x="370"
                  y="226"
                  width="220"
                  height="52"
                  rx="4"
                  fill={selectedId === 'rx' ? '#EFF6FF' : '#FFFFFF'}
                  stroke={selectedId === 'rx' ? '#2563EB' : '#94A3B8'}
                  strokeWidth={selectedId === 'rx' ? 2 : 1}
                />
                <text x="480" y="249" textAnchor="middle" className="font-mono text-[12px] font-semibold fill-slate-900">
                  uart_rx
                </text>
                <text x="480" y="266" textAnchor="middle" className="text-[10px] fill-slate-500">
                  3-pt vote · Parity/Framing err
                </text>
              </g>
            </svg>
          </div>

          {/* Selected Module Inspector */}
          <div className="bg-white border border-slate-200 rounded-md p-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div>
                <p className="text-xs font-mono text-slate-500">{active.file}</p>
                <h3 className="text-lg font-mono font-semibold text-slate-900 mt-1">{active.name}</h3>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">{active.summary}</p>
              <div className="pt-3 border-t border-slate-100">
                <p className="text-xs font-medium text-slate-500 mb-1">Interface</p>
                <p className="text-xs font-mono text-slate-800 bg-slate-50 p-2.5 rounded border border-slate-200">
                  {active.ports}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1">Key Design Decision</p>
                <p className="text-sm text-slate-700 leading-relaxed">{active.decision}</p>
              </div>
            </div>

            <button
              onClick={() => onNavigate('repository', active.file)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-[#2563EB] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-md transition-colors cursor-pointer"
            >
              <Code2 className="w-4 h-4" />
              Inspect {active.file.split('/').pop()}
            </button>
          </div>
        </div>
      </section>

      {/* TX / RX FSM State Flow */}
      <section className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">02. Finite-State Machines</h2>
          <p className="text-sm text-slate-600 mt-1">
            Compact binary-encoded 5-state FSMs advance strictly on synchronous <span className="font-mono text-slate-800">sample_tick</span> clock enables.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">TX FSM (uart_tx.v)</h3>
              <span className="text-xs font-mono text-slate-500">tx idle = 1</span>
            </div>
            <div className="space-y-2.5 text-sm">
              {[
                ['ST_IDLE (0)', 'Holds tx=1. Latches tx_data on tx_start; waits for next sample_tick to prevent runt start bit.'],
                ['ST_START (1)', 'Drives tx=0 for 16 sample ticks (1 full bit period).'],
                ['ST_DATA (2)', 'Shifts DATA_BITS LSB-first, 16 ticks per bit.'],
                ['ST_PARITY (3)', 'Skipped if PARITY_MODE=0. Drives ^data (even) or ~^data (odd).'],
                ['ST_STOP (4)', 'Drives tx=1 for STOP_BITS. Pulses tx_done; jumps straight to ST_START if tx_start held.'],
              ].map(([state, desc]) => (
                <div key={state} className="grid grid-cols-[120px_1fr] gap-3 py-2 border-t border-slate-100 first:border-t-0">
                  <span className="font-mono text-xs font-semibold text-slate-900">{state}</span>
                  <span className="text-xs text-slate-600 leading-relaxed">{desc}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">RX FSM (uart_rx.v)</h3>
              <span className="text-xs font-mono text-slate-500">3-pt majority vote</span>
            </div>
            <div className="space-y-2.5 text-sm">
              {[
                ['ST_IDLE (0)', 'Detects falling edge (rx_sync_prev && !rx_sync) when not in break recovery.'],
                ['ST_START (1)', 'Samples ticks 6, 7, 8 (~0.44..0.56 bit). Aborts to IDLE if majority is 1 (glitch rejected).'],
                ['ST_DATA (2)', 'Samples ticks 13, 14, 15 of each bit, shifting LSB-first into shift_reg.'],
                ['ST_PARITY (3)', 'Skipped if PARITY_MODE=0. Compares voted bit against expected parity.'],
                ['ST_STOP (4)', 'Checks stop bit(s). Emits rx_valid and error flags at N.56 bit time to catch back-to-back starts.'],
              ].map(([state, desc]) => (
                <div key={state} className="grid grid-cols-[120px_1fr] gap-3 py-2 border-t border-slate-100 first:border-t-0">
                  <span className="font-mono text-xs font-semibold text-slate-900">{state}</span>
                  <span className="text-xs text-slate-600 leading-relaxed">{desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Honest Technical Assessment & Environment Note */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
        <div className="bg-white border border-slate-200 rounded-md p-5 space-y-2">
          <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
            <Cpu className="w-4 h-4 text-[#2563EB]" />
            Initial Workspace Status
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            No pre-existing UART-CONTROLLER repository was present in this workspace, so all 19 repository files
            were authored from scratch in strict Verilog-2001 under <span className="font-mono">UART-CONTROLLER/</span>.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-5 space-y-2">
          <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
            <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
            EDA Tooling Availability
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Icarus Verilog, GTKWave, and Yosys are not installed in this browser container. No fabricated EDA logs
            or FPGA timing numbers are shown; exact CLI commands are included in Verification.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-5 space-y-2">
          <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
            <Activity className="w-4 h-4 text-[#2563EB]" />
            Interactive Behavioral Verification
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            The Simulator and Verification views execute a cycle-accurate TypeScript twin of the exact RTL FSMs
            and majority-vote counters, exporting IEEE-1364 VCD files you can open in GTKWave.
          </p>
        </div>
      </section>
    </div>
  );
}
