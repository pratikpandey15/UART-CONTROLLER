import uartConfigVh from '@/UART-CONTROLLER/rtl/uart_config.vh?raw';
import baudGenV from '@/UART-CONTROLLER/rtl/baud_generator.v?raw';
import uartRxSyncV from '@/UART-CONTROLLER/rtl/uart_rx_sync.v?raw';
import uartTxV from '@/UART-CONTROLLER/rtl/uart_tx.v?raw';
import uartRxV from '@/UART-CONTROLLER/rtl/uart_rx.v?raw';
import uartFifoV from '@/UART-CONTROLLER/rtl/uart_fifo.v?raw';
import uartTopV from '@/UART-CONTROLLER/rtl/uart_top.v?raw';

import uartFifoTbV from '@/UART-CONTROLLER/testbench/uart_fifo_tb.v?raw';
import uartTxTbV from '@/UART-CONTROLLER/testbench/uart_tx_tb.v?raw';
import uartRxTbV from '@/UART-CONTROLLER/testbench/uart_rx_tb.v?raw';
import uartTopTbV from '@/UART-CONTROLLER/testbench/uart_top_tb.v?raw';

import runSimSh from '@/UART-CONTROLLER/simulation/run_simulation.sh?raw';
import synthYs from '@/UART-CONTROLLER/synthesis/synth.ys?raw';
import waveformsReadme from '@/UART-CONTROLLER/waveforms/README.md?raw';
import archMd from '@/UART-CONTROLLER/docs/architecture.md?raw';
import timingMd from '@/UART-CONTROLLER/docs/timing_analysis.md?raw';
import readmeMd from '@/UART-CONTROLLER/README.md?raw';
import gitignoreTxt from '@/UART-CONTROLLER/.gitignore?raw';
import licenseTxt from '@/UART-CONTROLLER/LICENSE?raw';

export interface RepoFile {
  path: string;
  folder: 'rtl' | 'testbench' | 'simulation' | 'synthesis' | 'docs' | 'root';
  language: 'verilog' | 'bash' | 'markdown' | 'text';
  description: string;
  content: string;
}

export const REPO_FILES: RepoFile[] = [
  {
    path: 'rtl/uart_top.v',
    folder: 'rtl',
    language: 'verilog',
    description: 'Top-level parameterized UART controller with optional FIFO buffering.',
    content: uartTopV,
  },
  {
    path: 'rtl/uart_tx.v',
    folder: 'rtl',
    language: 'verilog',
    description: 'LSB-first transmitter FSM with zero-runt sample-tick launch.',
    content: uartTxV,
  },
  {
    path: 'rtl/uart_rx.v',
    folder: 'rtl',
    language: 'verilog',
    description: 'Majority-voting receiver FSM with error flags and break recovery.',
    content: uartRxV,
  },
  {
    path: 'rtl/baud_generator.v',
    folder: 'rtl',
    language: 'verilog',
    description: 'Rounded integer 16x oversampling clock-enable pulse generator.',
    content: baudGenV,
  },
  {
    path: 'rtl/uart_rx_sync.v',
    folder: 'rtl',
    language: 'verilog',
    description: 'Parameterized 2-FF ASYNC_REG synchronizer resetting high.',
    content: uartRxSyncV,
  },
  {
    path: 'rtl/uart_fifo.v',
    folder: 'rtl',
    language: 'verilog',
    description: 'Optional power-of-two synchronous FWFT FIFO buffer.',
    content: uartFifoV,
  },
  {
    path: 'rtl/uart_config.vh',
    folder: 'rtl',
    language: 'verilog',
    description: 'Shared parity, baud preset, and default configuration constants.',
    content: uartConfigVh,
  },
  {
    path: 'testbench/uart_top_tb.v',
    folder: 'testbench',
    language: 'verilog',
    description: 'Full-duplex loopback integration testbench (8N1, 7O2, 8E1 FIFO).',
    content: uartTopTbV,
  },
  {
    path: 'testbench/uart_tx_tb.v',
    folder: 'testbench',
    language: 'verilog',
    description: 'Independent serial decoder testbench for TX framing and bursts.',
    content: uartTxTbV,
  },
  {
    path: 'testbench/uart_rx_tb.v',
    folder: 'testbench',
    language: 'verilog',
    description: 'RX testbench with glitch, parity/framing error, and reset checks.',
    content: uartRxTbV,
  },
  {
    path: 'testbench/uart_fifo_tb.v',
    folder: 'testbench',
    language: 'verilog',
    description: 'Self-checking FIFO testbench covering wrap-around and overflow.',
    content: uartFifoTbV,
  },
  {
    path: 'simulation/run_simulation.sh',
    folder: 'simulation',
    language: 'bash',
    description: 'Icarus Verilog compile + vvp runner verifying zero failures.',
    content: runSimSh,
  },
  {
    path: 'synthesis/synth.ys',
    folder: 'synthesis',
    language: 'bash',
    description: 'Yosys elaboration, latch assertion, and generic gate summary.',
    content: synthYs,
  },
  {
    path: 'docs/architecture.md',
    folder: 'docs',
    language: 'markdown',
    description: 'Block diagram, module hierarchy, TX/RX FSMs, and trade-offs.',
    content: archMd,
  },
  {
    path: 'docs/timing_analysis.md',
    folder: 'docs',
    language: 'markdown',
    description: 'Baud divider math, drift tolerance, and zero-runt timing proof.',
    content: timingMd,
  },
  {
    path: 'waveforms/README.md',
    folder: 'docs',
    language: 'markdown',
    description: 'GTKWave setup and recommended signal grouping guide.',
    content: waveformsReadme,
  },
  {
    path: 'README.md',
    folder: 'root',
    language: 'markdown',
    description: 'Project overview, parameters, simulation commands, and limits.',
    content: readmeMd,
  },
  {
    path: '.gitignore',
    folder: 'root',
    language: 'text',
    description: 'Ignores compiled .vvp, .vcd, synthesis JSON, and build logs.',
    content: gitignoreTxt,
  },
  {
    path: 'LICENSE',
    folder: 'root',
    language: 'text',
    description: 'MIT License.',
    content: licenseTxt,
  },
];
