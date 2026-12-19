# UART Controller — RTL Design, Verification & Interactive Workbench

This repository contains two complementary parts:

1. **`UART-CONTROLLER/`** — A modular, synthesizable, parameterized **Verilog-2001 UART Controller** with self-checking testbenches, Icarus Verilog / GTKWave / Yosys scripts, and engineering documentation.
2. **Interactive Web Workbench (`src/`)** — A browser-based RTL design and verification companion featuring an interactive block diagram, cycle-accurate loopback waveform analyzer with IEEE-1364 VCD export, fault injection, live behavioral verification suite, baud-rate divider calculator, and one-click `.zip` repository exporter.

---

## Features

### Verilog-2001 RTL (`UART-CONTROLLER/rtl/`)
- **Single clock domain**: Uses synchronous `16×` clock-enable pulses (`sample_tick`) instead of derived clocks.
- **Configurable framing**: `DATA_BITS` (5–8), `PARITY_MODE` (None / Even / Odd), `STOP_BITS` (1 or 2).
- **Rounded baud-rate generator**: Minimizes baud mismatch across 9600, 19200, 38400, 57600, and 115200 bps with safe `clog2_safe` vector widths.
- **Zero-runt TX start bit**: `uart_tx` synchronizes start-bit launch to `sample_tick` and latches `tx_data` immediately on `tx_start`.
- **Glitch-resistant RX**: 2-FF `ASYNC_REG` synchronizer (`uart_rx_sync`) followed by 3-sample mid-bit majority voting.
- **Error reporting & back-to-back support**: Detects `parity_error` and `framing_error`, prevents repeated break-condition spam, and re-arms at the stop-bit midpoint.
- **Optional FIFO buffering**: Parameterized `USE_FIFO = 1` mode integrates verified FWFT TX/RX FIFOs (`uart_fifo.v`).

### Interactive Web Workbench (`src/`)
- **Overview**: Interactive clickable block diagram of `uart_top`, TX/RX FSM summaries, and design-decision notes.
- **Simulator & Waveform Analyzer**: Configurable frame format, ASCII/hex payload input, back-to-back bursts, fault injection (parity bit flip, bad stop bit, 2-tick RX glitch, mid-frame reset), zoomable GTKWave-style timing viewer with measurement cursor, decoded RX table, and `.vcd` export.
- **Verification**: Runs 21 deterministic assertions across the cycle-accurate TypeScript twin (`TX`, `RX`, `Loopback`, and `Baud` suites), plus copyable native EDA commands.
- **Timing Calculator**: Live rounded-divider matrix and error-% chart against `±1.5%` per-endpoint tolerance.
- **Repository Browser**: Syntax-highlighted source viewer, copy/save per file, and zero-dependency `.zip` export of `UART-CONTROLLER/`.

---

## Repository Structure

```text
.
├── UART-CONTROLLER/
│   ├── rtl/
│   │   ├── uart_config.vh
│   │   ├── baud_generator.v
│   │   ├── uart_rx_sync.v
│   │   ├── uart_tx.v
│   │   ├── uart_rx.v
│   │   ├── uart_fifo.v
│   │   └── uart_top.v
│   ├── testbench/
│   │   ├── uart_fifo_tb.v
│   │   ├── uart_tx_tb.v
│   │   ├── uart_rx_tb.v
│   │   └── uart_top_tb.v
│   ├── simulation/
│   │   └── run_simulation.sh
│   ├── synthesis/
│   │   └── synth.ys
│   ├── waveforms/
│   │   └── README.md
│   ├── docs/
│   │   ├── architecture.md
│   │   └── timing_analysis.md
│   ├── README.md
│   ├── .gitignore
│   └── LICENSE
├── src/
│   ├── components/       # Workbench UI views & SVG waveform viewer
│   ├── data/             # Raw-imported repo file manifest
│   ├── sim/              # Cycle-accurate UART engine, baud math, VCD & tests
│   └── utils/            # Zero-dependency ZIP archive builder
└── README.md
```

---

## Running the RTL Locally (Icarus Verilog, GTKWave & Yosys)

```bash
cd UART-CONTROLLER
chmod +x simulation/run_simulation.sh
./simulation/run_simulation.sh
```

Inspect waveforms in GTKWave:

```bash
gtkwave waveforms/uart_top_tb.vcd
```

Run synthesizability and latch checks in Yosys:

```bash
yosys -s synthesis/synth.ys
```

---

## Running the Web Workbench

```bash
npm install
npm run dev      # Development server
npm run build    # Production build
npm run lint     # TypeScript check (tsc --noEmit)
```

---

## Configuration Parameters (`uart_top`)

| Parameter | Default | Supported Values | Description |
| --- | ---: | --- | --- |
| `CLK_FREQ_HZ` | `50_000_000` | `> 0` | System clock frequency (Hz) |
| `BAUD_RATE` | `115_200` | `9600..115200+` | Target baud rate (bps) |
| `DATA_BITS` | `8` | `5, 6, 7, 8` | Data payload width |
| `PARITY_MODE` | `0` | `0`=None, `1`=Even, `2`=Odd | Parity generation and checking |
| `STOP_BITS` | `1` | `1, 2` | Stop bit count |
| `OVERSAMPLE` | `16` | `>= 8` | Sample ticks per bit period |
| `SYNC_STAGES` | `2` | `>= 2` | Synchronizer flip-flop stages |
| `USE_FIFO` | `0` | `0, 1` | Enable TX/RX FWFT FIFOs |
| `FIFO_DEPTH` | `16` | Power of 2 (`2..256`) | Depth per FIFO when `USE_FIFO = 1` |

---

## Verification Status

- **Static Verilog checks**: Passed across all 11 `.v`/`.vh` files (balanced blocks, zero `$fatal` SystemVerilog calls, zero generated clocks).
- **In-browser behavioral twin**: Passed all 21 assertions across `TX`, `RX`, `Loopback`, and `Baud` suites.
- **Native EDA tools**: `iverilog`, `vvp`, `gtkwave`, and `yosys` are not installed in the authoring container; no fabricated simulator or FPGA synthesis logs are included. Run `./simulation/run_simulation.sh` and `yosys -s synthesis/synth.ys` locally to obtain native RTL sign-off.

---

## License

MIT License — see [`UART-CONTROLLER/LICENSE`](UART-CONTROLLER/LICENSE).
