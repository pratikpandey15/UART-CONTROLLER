import { runUartLoopbackSim, calcParity, UartSimConfig } from './uartEngine';
import { computeBaudTiming } from './baudMath';

export interface VerificationCase {
  id: string;
  suite: 'TX' | 'RX' | 'Loopback' | 'Baud';
  name: string;
  passed: boolean;
  detail: string;
}

export interface SuiteSummary {
  cases: VerificationCase[];
  passed: number;
  failed: number;
  durationMs: number;
}

function hex(v: number): string {
  return `0x${v.toString(16).toUpperCase().padStart(2, '0')}`;
}

export function runFullBehavioralVerification(): SuiteSummary {
  const t0 = performance.now();
  const cases: VerificationCase[] = [];

  const push = (
    id: string,
    suite: VerificationCase['suite'],
    name: string,
    passed: boolean,
    detail: string
  ) => cases.push({ id, suite, name, passed, detail });

  // -------------------------------------------------------------------------
  // 1. TX Suite
  // -------------------------------------------------------------------------
  {
    const cfg: UartSimConfig = {
      clkFreqHz: 1_843_200,
      baudRate: 115_200,
      dataBits: 8,
      parityMode: 0,
      stopBits: 1,
      oversample: 16,
      syncStages: 2,
      simSampleDivOverride: 1,
    };
    const sim = runUartLoopbackSim([0xa5], cfg);
    const rstOk = sim.samples.slice(0, 4).every((s) => s.tx === 1 && s.txBusy === 0 && s.txDone === 0);
    push('tx-rst', 'TX', 'Reset holds TX idle high, clears busy/done', rstOk, rstOk ? 'tx=1, busy=0, done=0 during rst' : 'Unexpected reset value');

    // Decode LSB-first bits directly from txSegments
    const dataSegs = sim.txSegments.filter((seg) => seg.frameIndex === 0 && seg.kind === 'data');
    let decoded = 0;
    dataSegs.forEach((seg, i) => {
      decoded |= seg.bitValue << i;
    });
    const startSeg = sim.txSegments.find((seg) => seg.frameIndex === 0 && seg.kind === 'start');
    const stopSeg = sim.txSegments.find((seg) => seg.frameIndex === 0 && seg.kind === 'stop');
    const startWidthOk = !!startSeg && startSeg.endCycle - startSeg.startCycle === 16;
    push(
      'tx-start',
      'TX',
      'Start bit spans exactly 16 sample ticks (no runt bit)',
      startWidthOk,
      startSeg ? `Measured width = ${startSeg.endCycle - startSeg.startCycle} ticks` : 'No start bit found'
    );
    push(
      'tx-lsb',
      'TX',
      '8N1 LSB-first data serialization (0xA5)',
      decoded === 0xa5 && !!stopSeg && stopSeg.bitValue === 1,
      `Decoded ${hex(decoded)} from wire; stop=${stopSeg?.bitValue ?? 'missing'}`
    );

    // Even & Odd parity checks
    for (const mode of [1, 2] as const) {
      const pCfg = { ...cfg, parityMode: mode, stopBits: 2 as const };
      const pSim = runUartLoopbackSim([0x53, 0x57], pCfg);
      const p0 = pSim.txSegments.find((seg) => seg.frameIndex === 0 && seg.kind === 'parity');
      const p1 = pSim.txSegments.find((seg) => seg.frameIndex === 1 && seg.kind === 'parity');
      const exp0 = calcParity(0x53, 8, mode);
      const exp1 = calcParity(0x57, 8, mode);
      const ok = p0?.bitValue === exp0 && p1?.bitValue === exp1;
      push(
        `tx-par-${mode}`,
        'TX',
        mode === 1 ? '8E2 even parity generation (0x53, 0x57)' : '8O2 odd parity generation (0x53, 0x57)',
        ok,
        `Frame 0 parity=${p0?.bitValue} (exp ${exp0}), Frame 1 parity=${p1?.bitValue} (exp ${exp1})`
      );
    }

    // Back-to-back burst & tx_done count
    const burst = [0x00, 0xff, 0x55];
    const bSim = runUartLoopbackSim(burst, cfg, {}, { backToBack: true });
    const donePulses = bSim.samples.filter((s) => s.txDone === 1).length;
    const rxMatch =
      bSim.rxEvents.length === 3 &&
      bSim.rxEvents.every((e, i) => e.data === burst[i] && !e.parityError && !e.framingError);
    push(
      'tx-burst',
      'TX',
      'Consecutive back-to-back TX burst emits 3 tx_done pulses',
      donePulses === 3 && rxMatch,
      `tx_done pulses=${donePulses}, RX decoded=[${bSim.rxEvents.map((e) => hex(e.data)).join(', ')}]`
    );
  }

  // -------------------------------------------------------------------------
  // 2. RX Suite
  // -------------------------------------------------------------------------
  {
    const cfg: UartSimConfig = {
      clkFreqHz: 1_843_200,
      baudRate: 115_200,
      dataBits: 8,
      parityMode: 1,
      stopBits: 1,
      oversample: 16,
      syncStages: 2,
      simSampleDivOverride: 1,
    };

    // Valid frame
    const okSim = runUartLoopbackSim([0x5a], cfg);
    const okValid =
      okSim.rxEvents.length === 1 &&
      okSim.rxEvents[0].data === 0x5a &&
      !okSim.rxEvents[0].parityError &&
      !okSim.rxEvents[0].framingError;
    push('rx-valid', 'RX', 'Valid 8E1 reception (0x5A)', okValid, okValid ? 'data=0x5A, perr=0, ferr=0' : 'Mismatch');

    // Glitch rejection
    const glitchSim = runUartLoopbackSim([], cfg, { injectGlitchAtSample: 12 }, { idleLeadTicks: 40 });
    const glitchRejected = glitchSim.rxEvents.length === 0 && glitchSim.samples.some((s) => s.rxState === 1);
    push(
      'rx-glitch',
      'RX',
      'Rejects narrow 2-tick false start glitch',
      glitchRejected,
      glitchRejected
        ? 'Entered ST_START, rejected by 3-sample majority vote, 0 false frames'
        : `Events=${glitchSim.rxEvents.length}`
    );

    // Parity error injection
    const peSim = runUartLoopbackSim([0xc3], cfg, { flipParityOnFrameIndex: 0 });
    const peOk =
      peSim.rxEvents.length === 1 &&
      peSim.rxEvents[0].data === 0xc3 &&
      peSim.rxEvents[0].parityError &&
      !peSim.rxEvents[0].framingError;
    push(
      'rx-perr',
      'RX',
      'Detects corrupted parity bit (0xC3)',
      peOk,
      peOk ? 'data=0xC3, parity_error=1, framing_error=0' : 'Parity error flag missed'
    );

    // Framing error injection
    const feSim = runUartLoopbackSim([0x7e], cfg, { forceBadStopOnFrameIndex: 0 });
    const feOk =
      feSim.rxEvents.length === 1 &&
      feSim.rxEvents[0].data === 0x7e &&
      !feSim.rxEvents[0].parityError &&
      feSim.rxEvents[0].framingError;
    push(
      'rx-ferr',
      'RX',
      'Detects missing stop bit / framing error (0x7E)',
      feOk,
      feOk ? 'data=0x7E, parity_error=0, framing_error=1' : 'Framing error flag missed'
    );

    // Mid-frame reset (synchronous rst asserted at cycle 40 takes effect at cycle 41)
    const rstSim = runUartLoopbackSim([0x99], cfg, { assertResetAtSample: 40 });
    const duringRst = rstSim.samples.filter((s) => s.cycle >= 41 && s.cycle < 44);
    const wasActiveBeforeRst = rstSim.samples.find((s) => s.cycle === 40)?.rxBusy === 1;
    const midRstOk =
      wasActiveBeforeRst &&
      duringRst.length === 3 &&
      duringRst.every((s) => s.rxBusy === 0 && s.rxValid === 0) &&
      rstSim.rxEvents.length === 0;
    push(
      'rx-midrst',
      'RX',
      'Reset during active reception aborts cleanly',
      midRstOk,
      midRstOk
        ? 'Active rx_busy=1 aborted to IDLE on next posedge; 0 ghost frames'
        : `wasActive=${wasActiveBeforeRst}, events=${rstSim.rxEvents.length}`
    );

    // Back-to-back RX
    const seq = [0x12, 0x34, 0x56];
    const b2bSim = runUartLoopbackSim(seq, cfg, {}, { backToBack: true });
    const b2bOk =
      b2bSim.rxEvents.length === 3 &&
      b2bSim.rxEvents.every((e, i) => e.data === seq[i] && !e.parityError && !e.framingError);
    push(
      'rx-b2b',
      'RX',
      'Back-to-back 8E1 reception without idle gap',
      b2bOk,
      `Received [${b2bSim.rxEvents.map((e) => hex(e.data)).join(', ')}]`
    );
  }

  // -------------------------------------------------------------------------
  // 3. Multi-Configuration Loopback Suite
  // -------------------------------------------------------------------------
  const loopbackConfigs: Array<{
    id: string;
    label: string;
    baud: number;
    dataBits: 5 | 6 | 7 | 8;
    parityMode: 0 | 1 | 2;
    stopBits: 1 | 2;
    bytes: number[];
  }> = [
    {
      id: 'lb-8n1',
      label: '8N1 @ 115200 pattern sweep',
      baud: 115_200,
      dataBits: 8,
      parityMode: 0,
      stopBits: 1,
      bytes: [0x00, 0xff, 0x55, 0xaa, 0xa5, 0x5a, 0x01, 0x80],
    },
    {
      id: 'lb-8e1',
      label: '8E1 @ 57600 ASCII "UART"',
      baud: 57_600,
      dataBits: 8,
      parityMode: 1,
      stopBits: 1,
      bytes: [0x55, 0x41, 0x52, 0x54],
    },
    {
      id: 'lb-7o2',
      label: '7O2 @ 38400 mixed patterns',
      baud: 38_400,
      dataBits: 7,
      parityMode: 2,
      stopBits: 2,
      bytes: [0x00, 0x2a, 0x55, 0x7f],
    },
    {
      id: 'lb-5n1',
      label: '5N1 @ 9600 legacy width',
      baud: 9_600,
      dataBits: 5,
      parityMode: 0,
      stopBits: 1,
      bytes: [0x00, 0x15, 0x0a, 0x1f],
    },
  ];

  for (const lc of loopbackConfigs) {
    const sim = runUartLoopbackSim(lc.bytes, {
      clkFreqHz: 50_000_000,
      baudRate: lc.baud,
      dataBits: lc.dataBits,
      parityMode: lc.parityMode,
      stopBits: lc.stopBits,
      oversample: 16,
      syncStages: 2,
      simSampleDivOverride: 1, // Keep browser run instant while preserving exact 16x FSM timing
    });
    const ok =
      sim.rxEvents.length === lc.bytes.length &&
      sim.rxEvents.every((e, i) => e.data === lc.bytes[i] && !e.parityError && !e.framingError);
    push(
      lc.id,
      'Loopback',
      lc.label,
      ok,
      `${sim.rxEvents.length}/${lc.bytes.length} frames matched (${sim.rxEvents.map((e) => hex(e.data)).join(', ')})`
    );
  }

  // -------------------------------------------------------------------------
  // 4. Baud Divider Accuracy Suite (50 MHz system clock)
  // -------------------------------------------------------------------------
  for (const baud of [9600, 19200, 38400, 57600, 115200]) {
    const res = computeBaudTiming(50_000_000, baud, 16, 8, false, 1);
    const ok = res.status === 'ok' && Math.abs(res.errorPct) < 1.0;
    push(
      `baud-${baud}`,
      'Baud',
      `50 MHz -> ${baud} bps divider error < 1.0%`,
      ok,
      `DIV=${res.sampleDiv} (${res.counterWidth}-bit), actual=${res.actualBaud.toFixed(1)} bps, err=${res.errorPct >= 0 ? '+' : ''}${res.errorPct.toFixed(3)}%`
    );
  }

  const passed = cases.filter((c) => c.passed).length;
  const failed = cases.length - passed;
  return {
    cases,
    passed,
    failed,
    durationMs: Math.max(0.1, performance.now() - t0),
  };
}
