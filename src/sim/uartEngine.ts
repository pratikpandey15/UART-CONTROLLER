export type ParityMode = 0 | 1 | 2; // 0: NONE, 1: EVEN, 2: ODD
export type FsmState = 0 | 1 | 2 | 3 | 4;

export const STATE_NAMES: Record<FsmState, string> = {
  0: 'IDLE',
  1: 'START',
  2: 'DATA',
  3: 'PARITY',
  4: 'STOP',
};

export interface UartSimConfig {
  clkFreqHz: number;
  baudRate: number;
  dataBits: 5 | 6 | 7 | 8;
  parityMode: ParityMode;
  stopBits: 1 | 2;
  oversample: number;
  syncStages: number;
  /** Optional clock divider override for compact waveforms (1 = 16 ticks per bit). */
  simSampleDivOverride?: number;
}

export interface FaultInjection {
  injectGlitchAtSample?: number; // Forces rx_raw low for 2 ticks while idle
  flipParityOnFrameIndex?: number; // 0-based frame index whose parity bit is inverted on wire
  forceBadStopOnFrameIndex?: number; // 0-based frame index whose final stop bit is forced low
  assertResetAtSample?: number; // Asserts synchronous rst for 4 cycles mid-simulation
}

export interface WaveSample {
  cycle: number;
  sampleTick: number;
  baudTick: number;
  rst: number;
  txStart: number;
  txData: number;
  tx: number;
  txBusy: number;
  txDone: number;
  txState: FsmState;
  rxRaw: number;
  rxSync: number;
  rxData: number;
  rxValid: number;
  rxBusy: number;
  parityError: number;
  framingError: number;
  rxState: FsmState;
  rxOsCnt: number;
  sampleVoteEvent: number; // 1 when majority vote is evaluated this cycle
  votedBit: number;
}

export interface RxEvent {
  cycle: number;
  data: number;
  parityError: boolean;
  framingError: boolean;
}

export interface BitSegment {
  label: string;
  startCycle: number;
  endCycle: number;
  bitValue: number;
  kind: 'idle' | 'start' | 'data' | 'parity' | 'stop' | 'error';
  frameIndex: number;
}

export interface SimResult {
  samples: WaveSample[];
  rxEvents: RxEvent[];
  txSegments: BitSegment[];
  sampleDivUsed: number;
  cyclesPerBit: number;
  totalCycles: number;
}

export function calcParity(data: number, dataBits: number, mode: ParityMode): number {
  if (mode === 0) return 0;
  let ones = 0;
  for (let i = 0; i < dataBits; i++) {
    if ((data >> i) & 1) ones++;
  }
  const xorVal = ones & 1;
  return mode === 1 ? xorVal : xorVal ^ 1;
}

function majority3(a: number, b: number, c: number): number {
  return (a & b) | (b & c) | (a & c);
}

/**
 * Cycle-accurate behavioral mirror of:
 *   rtl/baud_generator.v, rtl/uart_rx_sync.v, rtl/uart_tx.v, rtl/uart_rx.v
 */
export function runUartLoopbackSim(
  txQueue: number[],
  cfg: UartSimConfig,
  faults: FaultInjection = {},
  options: { backToBack?: boolean; idleLeadTicks?: number; idleTailTicks?: number; externalRxDrive?: (cycle: number, sampleTick: number) => number | null } = {}
): SimResult {
  const os = Math.max(8, cfg.oversample);
  const targetTickHz = cfg.baudRate * os;
  const computedDiv = Math.max(1, Math.floor((cfg.clkFreqHz + Math.floor(targetTickHz / 2)) / targetTickHz));
  const sampleDiv = cfg.simSampleDivOverride ?? computedDiv;
  const dataMask = (1 << cfg.dataBits) - 1;
  const backToBack = options.backToBack ?? true;
  const idleLeadTicks = options.idleLeadTicks ?? 6;
  const idleTailTicks = options.idleTailTicks ?? 12;

  const startS0 = Math.floor(os / 2) - 2;
  const startS1 = Math.floor(os / 2) - 1;
  const startS2 = Math.floor(os / 2);
  const bitS0 = os - 3;
  const bitS1 = os - 2;
  const bitS2 = os - 1;

  // baud_generator registers
  let divCnt = 0;
  let bgOsCnt = 0;
  let sampleTick = 0;
  let baudTick = 0;

  // uart_rx_sync pipeline (reset high)
  const syncPipe = new Array(Math.max(2, cfg.syncStages)).fill(1);

  // uart_tx registers
  let txState: FsmState = 0;
  let txPending = 0;
  let txShift = 0;
  let txParity = 0;
  let txOsCnt = 0;
  let txBitIdx = 0;
  let txStopIdx = 0;
  let tx = 1;
  let txDone = 0;
  let txFrameIndex = -1;

  // uart_rx registers
  let rxState: FsmState = 0;
  let rxSyncPrev = 1;
  let rxWaitIdleHigh = 0;
  let rxShift = 0;
  let rxData = 0;
  let rxValid = 0;
  let parityError = 0;
  let framingError = 0;
  let parityErrR = 0;
  let framingErrR = 0;
  let majS0 = 1;
  let majS1 = 1;
  let rxOsCnt = 0;
  let rxBitIdx = 0;
  let rxStopIdx = 0;

  // Stimulus tracker
  let nextIdx = 0;
  let rst = 1;
  let ticksSinceReset = 0;

  const bitsPerFrame = 1 + cfg.dataBits + (cfg.parityMode !== 0 ? 1 : 0) + cfg.stopBits;
  const estTicks =
    6 +
    idleLeadTicks +
    txQueue.length * (bitsPerFrame * os + (backToBack ? 1 : os)) +
    idleTailTicks +
    (faults.injectGlitchAtSample !== undefined ? os : 0);
  const maxCycles = Math.max(100, estTicks * sampleDiv);

  const samples: WaveSample[] = [];
  const rxEvents: RxEvent[] = [];
  const txSegments: BitSegment[] = [];

  let activeSeg: BitSegment | null = null;
  const startSeg = (cycle: number, label: string, bitValue: number, kind: BitSegment['kind'], frameIndex: number) => {
    if (activeSeg) {
      activeSeg.endCycle = cycle;
      if (activeSeg.endCycle > activeSeg.startCycle) txSegments.push(activeSeg);
    }
    activeSeg = { label, startCycle: cycle, endCycle: cycle, bitValue, kind, frameIndex };
  };

  let doneCount = 0;
  let idleTicksAfterDone = 0;

  for (let cycle = 0; cycle < maxCycles; cycle++) {
    // Synchronous reset: first 4 cycles + optional mid-frame reset fault
    const isFaultReset =
      faults.assertResetAtSample !== undefined &&
      cycle >= faults.assertResetAtSample * sampleDiv &&
      cycle < (faults.assertResetAtSample + 4) * sampleDiv;
    rst = cycle < 4 * sampleDiv || isFaultReset ? 1 : 0;

    // Decide stimulus tx_start & tx_data
    let txStart = 0;
    let txDataIn = 0;
    if (!rst && nextIdx < txQueue.length && ticksSinceReset >= idleLeadTicks) {
      const busyNow = txState !== 0 || txPending === 1;
      if (!busyNow && (backToBack || nextIdx === 0 || doneCount === nextIdx)) {
        txStart = 1;
        txDataIn = txQueue[nextIdx] & dataMask;
      } else if (backToBack && txState === 4 && nextIdx < txQueue.length) {
        // Hold tx_start with next byte queued for zero-bubble launch
        txStart = 1;
        txDataIn = txQueue[nextIdx] & dataMask;
      }
    }

    // Compute wire level (tx with optional fault injection)
    let txOnWire = tx;
    const isParityFault =
      txState === 3 && faults.flipParityOnFrameIndex !== undefined && txFrameIndex === faults.flipParityOnFrameIndex;
    const isStopFault =
      txState === 4 &&
      txStopIdx === cfg.stopBits - 1 &&
      faults.forceBadStopOnFrameIndex !== undefined &&
      txFrameIndex === faults.forceBadStopOnFrameIndex;

    if (isParityFault) txOnWire = tx ^ 1;
    if (isStopFault) txOnWire = 0;

    let rxRaw = txOnWire;
    if (options.externalRxDrive) {
      const ext = options.externalRxDrive(cycle, sampleTick);
      if (ext !== null) rxRaw = ext;
    } else if (
      !rst &&
      faults.injectGlitchAtSample !== undefined &&
      cycle >= faults.injectGlitchAtSample * sampleDiv &&
      cycle < (faults.injectGlitchAtSample + 2) * sampleDiv
    ) {
      rxRaw = 0;
    }

    const rxSyncNow = syncPipe[syncPipe.length - 1];
    const txBusyNow = txState !== 0 || txPending === 1 ? 1 : 0;
    const rxBusyNow = rxState !== 0 ? 1 : 0;

    // Sample vote observability before clock edge
    let sampleVoteEvent = 0;
    let votedBitNow = 1;
    if (!rst && sampleTick) {
      if (
        (rxState === 1 && rxOsCnt === startS2) ||
        ((rxState === 2 || rxState === 3 || rxState === 4) && rxOsCnt === bitS2)
      ) {
        sampleVoteEvent = 1;
        votedBitNow = majority3(majS0, majS1, rxSyncNow);
      }
    }

    samples.push({
      cycle,
      sampleTick,
      baudTick,
      rst,
      txStart,
      txData: txDataIn,
      tx: txOnWire,
      txBusy: txBusyNow,
      txDone,
      txState,
      rxRaw,
      rxSync: rxSyncNow,
      rxData,
      rxValid,
      rxBusy: rxBusyNow,
      parityError,
      framingError,
      rxState,
      rxOsCnt,
      sampleVoteEvent,
      votedBit: votedBitNow,
    });

    // Advance on posedge clk (capture pre-edge values for non-blocking semantics)
    const prevSampleTick = sampleTick;
    const prevRxSync = rxSyncNow;

    if (rst) {
      divCnt = 0;
      bgOsCnt = 0;
      sampleTick = 0;
      baudTick = 0;
      syncPipe.fill(1);

      txState = 0;
      txPending = 0;
      txShift = 0;
      txParity = 0;
      txOsCnt = 0;
      txBitIdx = 0;
      txStopIdx = 0;
      tx = 1;
      txDone = 0;

      rxState = 0;
      rxSyncPrev = 1;
      rxWaitIdleHigh = 0;
      rxShift = 0;
      rxData = 0;
      rxValid = 0;
      parityError = 0;
      framingError = 0;
      parityErrR = 0;
      framingErrR = 0;
      majS0 = 1;
      majS1 = 1;
      rxOsCnt = 0;
      rxBitIdx = 0;
      rxStopIdx = 0;
      ticksSinceReset = 0;
      startSeg(cycle + 1, 'RST', 1, 'idle', -1);
      continue;
    }

    // 1. baud_generator
    sampleTick = 0;
    baudTick = 0;
    if (divCnt >= sampleDiv - 1) {
      divCnt = 0;
      sampleTick = 1;
      ticksSinceReset += 1;
      if (bgOsCnt >= os - 1) {
        bgOsCnt = 0;
        baudTick = 1;
      } else {
        bgOsCnt += 1;
      }
    } else {
      divCnt += 1;
    }

    // 2. uart_rx_sync
    for (let s = syncPipe.length - 1; s > 0; s--) {
      syncPipe[s] = syncPipe[s - 1];
    }
    syncPipe[0] = rxRaw;

    // 3. uart_tx
    txDone = 0;
    switch (txState) {
      case 0: {
        tx = 1;
        txOsCnt = 0;
        txBitIdx = 0;
        txStopIdx = 0;
        if (!txPending && txStart) {
          txShift = txDataIn;
          txParity = calcParity(txDataIn, cfg.dataBits, cfg.parityMode);
          txFrameIndex = nextIdx;
          nextIdx += 1;
          if (prevSampleTick) {
            tx = 0;
            txPending = 0;
            txState = 1;
            startSeg(cycle + 1, 'START', 0, 'start', txFrameIndex);
          } else {
            txPending = 1;
          }
        } else if (txPending && prevSampleTick) {
          txPending = 0;
          tx = 0;
          txState = 1;
          startSeg(cycle + 1, 'START', 0, 'start', txFrameIndex);
        }
        break;
      }
      case 1: {
        tx = 0;
        if (prevSampleTick) {
          if (txOsCnt === os - 1) {
            txOsCnt = 0;
            txBitIdx = 0;
            tx = txShift & 1;
            txShift = txShift >> 1;
            txState = 2;
            startSeg(cycle + 1, 'D0', tx, 'data', txFrameIndex);
          } else {
            txOsCnt += 1;
          }
        }
        break;
      }
      case 2: {
        if (prevSampleTick) {
          if (txOsCnt === os - 1) {
            txOsCnt = 0;
            if (txBitIdx === cfg.dataBits - 1) {
              if (cfg.parityMode !== 0) {
                tx = txParity;
                txState = 3;
                const bad = faults.flipParityOnFrameIndex === txFrameIndex;
                startSeg(cycle + 1, bad ? 'P!' : 'P', bad ? tx ^ 1 : tx, bad ? 'error' : 'parity', txFrameIndex);
              } else {
                tx = 1;
                txStopIdx = 0;
                txState = 4;
                const bad = cfg.stopBits === 1 && faults.forceBadStopOnFrameIndex === txFrameIndex;
                startSeg(cycle + 1, bad ? 'S!' : 'STOP', bad ? 0 : 1, bad ? 'error' : 'stop', txFrameIndex);
              }
            } else {
              txBitIdx += 1;
              tx = txShift & 1;
              txShift = txShift >> 1;
              startSeg(cycle + 1, `D${txBitIdx}`, tx, 'data', txFrameIndex);
            }
          } else {
            txOsCnt += 1;
          }
        }
        break;
      }
      case 3: {
        if (prevSampleTick) {
          if (txOsCnt === os - 1) {
            txOsCnt = 0;
            tx = 1;
            txStopIdx = 0;
            txState = 4;
            const bad = cfg.stopBits === 1 && faults.forceBadStopOnFrameIndex === txFrameIndex;
            startSeg(cycle + 1, bad ? 'S!' : 'STOP', bad ? 0 : 1, bad ? 'error' : 'stop', txFrameIndex);
          } else {
            txOsCnt += 1;
          }
        }
        break;
      }
      case 4: {
        tx = 1;
        if (prevSampleTick) {
          if (txOsCnt === os - 1) {
            txOsCnt = 0;
            if (txStopIdx === cfg.stopBits - 1) {
              txDone = 1;
              doneCount += 1;
              if (backToBack && txStart && nextIdx < txQueue.length) {
                txShift = txDataIn;
                txParity = calcParity(txDataIn, cfg.dataBits, cfg.parityMode);
                txFrameIndex = nextIdx;
                nextIdx += 1;
                txBitIdx = 0;
                txStopIdx = 0;
                tx = 0;
                txState = 1;
                startSeg(cycle + 1, 'START', 0, 'start', txFrameIndex);
              } else {
                txState = 0;
                startSeg(cycle + 1, 'IDLE', 1, 'idle', -1);
              }
            } else {
              txStopIdx += 1;
              const bad = faults.forceBadStopOnFrameIndex === txFrameIndex;
              startSeg(cycle + 1, bad ? 'S2!' : 'STOP2', bad ? 0 : 1, bad ? 'error' : 'stop', txFrameIndex);
            }
          } else {
            txOsCnt += 1;
          }
        }
        break;
      }
    }

    // 4. uart_rx
    rxValid = 0;
    parityError = 0;
    framingError = 0;
    if (prevRxSync === 1) rxWaitIdleHigh = 0;

    switch (rxState) {
      case 0: {
        rxOsCnt = 0;
        rxBitIdx = 0;
        rxStopIdx = 0;
        parityErrR = 0;
        framingErrR = 0;
        majS0 = 1;
        majS1 = 1;
        if (!rxWaitIdleHigh && rxSyncPrev === 1 && prevRxSync === 0) {
          rxState = 1;
        }
        break;
      }
      case 1: {
        if (prevSampleTick) {
          if (rxOsCnt === startS0) {
            majS0 = prevRxSync;
            rxOsCnt += 1;
          } else if (rxOsCnt === startS1) {
            majS1 = prevRxSync;
            rxOsCnt += 1;
          } else if (rxOsCnt === startS2) {
            const vb = majority3(majS0, majS1, prevRxSync);
            rxOsCnt = 0;
            if (vb === 0) {
              rxBitIdx = 0;
              rxState = 2;
            } else {
              rxState = 0;
            }
          } else {
            rxOsCnt += 1;
          }
        }
        break;
      }
      case 2: {
        if (prevSampleTick) {
          if (rxOsCnt === bitS0) {
            majS0 = prevRxSync;
            rxOsCnt += 1;
          } else if (rxOsCnt === bitS1) {
            majS1 = prevRxSync;
            rxOsCnt += 1;
          } else if (rxOsCnt === bitS2) {
            const vb = majority3(majS0, majS1, prevRxSync);
            rxOsCnt = 0;
            rxShift = ((vb << (cfg.dataBits - 1)) | (rxShift >> 1)) & dataMask;
            if (rxBitIdx === cfg.dataBits - 1) {
              if (cfg.parityMode !== 0) {
                rxState = 3;
              } else {
                rxStopIdx = 0;
                rxState = 4;
              }
            } else {
              rxBitIdx += 1;
            }
          } else {
            rxOsCnt += 1;
          }
        }
        break;
      }
      case 3: {
        if (prevSampleTick) {
          if (rxOsCnt === bitS0) {
            majS0 = prevRxSync;
            rxOsCnt += 1;
          } else if (rxOsCnt === bitS1) {
            majS1 = prevRxSync;
            rxOsCnt += 1;
          } else if (rxOsCnt === bitS2) {
            const vb = majority3(majS0, majS1, prevRxSync);
            rxOsCnt = 0;
            const expP = calcParity(rxShift, cfg.dataBits, cfg.parityMode);
            if (vb !== expP) parityErrR = 1;
            rxStopIdx = 0;
            rxState = 4;
          } else {
            rxOsCnt += 1;
          }
        }
        break;
      }
      case 4: {
        if (prevSampleTick) {
          if (rxOsCnt === bitS0) {
            majS0 = prevRxSync;
            rxOsCnt += 1;
          } else if (rxOsCnt === bitS1) {
            majS1 = prevRxSync;
            rxOsCnt += 1;
          } else if (rxOsCnt === bitS2) {
            const vb = majority3(majS0, majS1, prevRxSync);
            rxOsCnt = 0;
            if (vb !== 1) framingErrR = 1;
            if (rxStopIdx === cfg.stopBits - 1) {
              rxData = rxShift;
              rxValid = 1;
              parityError = parityErrR;
              framingError = framingErrR || vb !== 1 ? 1 : 0;
              rxEvents.push({
                cycle: cycle + 1,
                data: rxData,
                parityError: parityError === 1,
                framingError: framingError === 1,
              });
              if (prevRxSync === 0 && vb !== 1) rxWaitIdleHigh = 1;
              rxState = 0;
            } else {
              rxStopIdx += 1;
            }
          } else {
            rxOsCnt += 1;
          }
        }
        break;
      }
    }

    rxSyncPrev = prevRxSync;

    if (nextIdx >= txQueue.length && txState === 0 && rxState === 0 && txPending === 0) {
      if (prevSampleTick) idleTicksAfterDone += 1;
      if (idleTicksAfterDone >= idleTailTicks) break;
    }
  }

  const finalSeg = activeSeg as BitSegment | null;
  if (finalSeg) {
    finalSeg.endCycle = samples.length;
    if (finalSeg.endCycle > finalSeg.startCycle) txSegments.push(finalSeg);
  }

  return {
    samples,
    rxEvents,
    txSegments,
    sampleDivUsed: sampleDiv,
    cyclesPerBit: os * sampleDiv,
    totalCycles: samples.length,
  };
}
