export interface BaudCalcResult {
  clkFreqHz: number;
  targetBaud: number;
  oversample: number;
  targetTickHz: number;
  exactRatio: number;
  sampleDiv: number;
  counterWidth: number;
  actualBaud: number;
  errorPct: number;
  frameBits: number;
  stopMidDriftPct: number;
  status: 'ok' | 'warn' | 'invalid';
  note: string;
}

export function clog2Safe(value: number): number {
  let v = value - 1;
  if (v <= 0) return 1;
  let bits = 0;
  while (v > 0) {
    v >>= 1;
    bits += 1;
  }
  return bits;
}

export function computeBaudTiming(
  clkFreqHz: number,
  targetBaud: number,
  oversample = 16,
  dataBits = 8,
  parityEnabled = false,
  stopBits = 1
): BaudCalcResult {
  const frameBits = 1 + dataBits + (parityEnabled ? 1 : 0) + stopBits;
  const targetTickHz = targetBaud * oversample;

  if (clkFreqHz <= 0 || targetBaud <= 0 || oversample < 8) {
    return {
      clkFreqHz,
      targetBaud,
      oversample,
      targetTickHz,
      exactRatio: 0,
      sampleDiv: 1,
      counterWidth: 1,
      actualBaud: 0,
      errorPct: 100,
      frameBits,
      stopMidDriftPct: 100,
      status: 'invalid',
      note: 'Clock, baud rate, or oversample outside valid bounds.',
    };
  }

  const exactRatio = clkFreqHz / targetTickHz;
  const rawDiv = Math.floor((clkFreqHz + Math.floor(targetTickHz / 2)) / targetTickHz);
  const sampleDiv = Math.max(1, rawDiv);
  const counterWidth = clog2Safe(sampleDiv);
  const actualBaud = clkFreqHz / (sampleDiv * oversample);
  const errorPct = ((actualBaud - targetBaud) / targetBaud) * 100;
  const absErr = Math.abs(errorPct);
  const stopMidDriftPct = (frameBits - 0.5) * absErr;

  if (clkFreqHz < targetTickHz) {
    return {
      clkFreqHz,
      targetBaud,
      oversample,
      targetTickHz,
      exactRatio,
      sampleDiv,
      counterWidth,
      actualBaud,
      errorPct,
      frameBits,
      stopMidDriftPct,
      status: 'invalid',
      note: 'Clock frequency is below BAUD_RATE * OVERSAMPLE; divider clamped to 1.',
    };
  }

  if (absErr <= 1.5 && stopMidDriftPct <= 20) {
    return {
      clkFreqHz,
      targetBaud,
      oversample,
      targetTickHz,
      exactRatio,
      sampleDiv,
      counterWidth,
      actualBaud,
      errorPct,
      frameBits,
      stopMidDriftPct,
      status: 'ok',
      note: 'Within standard +/-1.5% per-endpoint tolerance.',
    };
  }

  if (absErr <= 3.0 && stopMidDriftPct <= 35) {
    return {
      clkFreqHz,
      targetBaud,
      oversample,
      targetTickHz,
      exactRatio,
      sampleDiv,
      counterWidth,
      actualBaud,
      errorPct,
      frameBits,
      stopMidDriftPct,
      status: 'warn',
      note: 'Marginal error; consider a higher clock or fractional accumulator.',
    };
  }

  return {
    clkFreqHz,
    targetBaud,
    oversample,
    targetTickHz,
    exactRatio,
    sampleDiv,
    counterWidth,
    actualBaud,
    errorPct,
    frameBits,
    stopMidDriftPct,
    status: 'invalid',
    note: 'Baud error exceeds safe UART sampling window.',
  };
}

export const COMMON_BAUDS = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];
export const COMMON_CLOCKS_MHZ = [12, 25, 50, 100, 125];
