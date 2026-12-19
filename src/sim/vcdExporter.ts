import { SimResult, UartSimConfig } from './uartEngine';

function toBin(value: number, width: number): string {
  return (value >>> 0).toString(2).padStart(width, '0').slice(-width);
}

/**
 * Generates an IEEE-1364 VCD waveform file from a simulated UART trace
 * that opens directly in GTKWave.
 */
export function exportToVcd(sim: SimResult, cfg: UartSimConfig): string {
  const halfPeriodNs = Math.max(1, Math.round(1e9 / (cfg.clkFreqHz * 2)));
  const lines: string[] = [
    '$date',
    `  ${new Date().toISOString()}`,
    '$end',
    '$version',
    '  UART Controller Workbench Cycle-Accurate Behavioral Export',
    '$end',
    '$timescale 1ns $end',
    '$scope module uart_top_tb $end',
    '$var wire 1 ! clk $end',
    '$var wire 1 " rst $end',
    '$var wire 1 # sample_tick $end',
    '$var wire 1 $ baud_tick $end',
    '$var wire 1 % tx_start $end',
    `$var wire ${cfg.dataBits} & tx_data [${cfg.dataBits - 1}:0] $end`,
    '$var wire 1 \' tx $end',
    '$var wire 1 ( tx_busy $end',
    '$var wire 1 ) tx_done $end',
    '$var wire 3 * tx_state [2:0] $end',
    '$var wire 1 + rx_raw $end',
    '$var wire 1 , rx_sync $end',
    `$var wire ${cfg.dataBits} - rx_data [${cfg.dataBits - 1}:0] $end`,
    '$var wire 1 . rx_valid $end',
    '$var wire 1 / rx_busy $end',
    '$var wire 1 0 parity_error $end',
    '$var wire 1 1 framing_error $end',
    '$var wire 3 2 rx_state [2:0] $end',
    '$upscope $end',
    '$enddefinitions $end',
  ];

  let prev: Record<string, string> = {};
  for (const s of sim.samples) {
    const tRise = s.cycle * halfPeriodNs * 2;
    const tFall = tRise + halfPeriodNs;
    const vals: Record<string, string> = {
      '!': '1',
      '"': String(s.rst),
      '#': String(s.sampleTick),
      '$': String(s.baudTick),
      '%': String(s.txStart),
      '&': `b${toBin(s.txData, cfg.dataBits)}`,
      "'": String(s.tx),
      '(': String(s.txBusy),
      ')': String(s.txDone),
      '*': `b${toBin(s.txState, 3)}`,
      '+': String(s.rxRaw),
      ',': String(s.rxSync),
      '-': `b${toBin(s.rxData, cfg.dataBits)}`,
      '.': String(s.rxValid),
      '/': String(s.rxBusy),
      '0': String(s.parityError),
      '1': String(s.framingError),
      '2': `b${toBin(s.rxState, 3)}`,
    };

    lines.push(`#${tRise}`);
    if (s.cycle === 0) {
      lines.push('$dumpvars');
      for (const [id, v] of Object.entries(vals)) {
        lines.push(v.startsWith('b') ? `${v} ${id}` : `${v}${id}`);
        prev[id] = v;
      }
      lines.push('$end');
    } else {
      for (const [id, v] of Object.entries(vals)) {
        if (prev[id] !== v) {
          lines.push(v.startsWith('b') ? `${v} ${id}` : `${v}${id}`);
          prev[id] = v;
        }
      }
    }

    lines.push(`#${tFall}`);
    lines.push('0!');
  }

  return lines.join('\n') + '\n';
}
