<h1 align="center">UART Controller: RTL Design, Verification & Interactive Workbench</h1>

<p align="center">
  <strong>A parameterized, synthesizable Verilog-2001 UART with oversampled RX, configurable framing, optional FIFO buffering, and a browser-based verification workbench</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/HDL-Verilog--2001-0077B6?style=for-the-badge" alt="Verilog-2001" />
  <img src="https://img.shields.io/badge/Simulation-Icarus%20Verilog-00B4D8?style=for-the-badge" alt="Icarus Verilog" />
  <img src="https://img.shields.io/badge/Waveforms-GTKWave-FF9E00?style=for-the-badge" alt="GTKWave" />
  <img src="https://img.shields.io/badge/Synthesis-Yosys-7209B7?style=for-the-badge" alt="Yosys" />
  <img src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge" alt="MIT License" />
</p>

<p align="center">
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-architecture">Architecture</a> •
  <a href="#-configuration">Configuration</a> •
  <a href="#-verification">Verification</a> •
  <a href="#-web-workbench">Web Workbench</a> •
  <a href="#-roadmap">Roadmap</a>
</p>

---

## 📌 Table of Contents

- [Overview](#-overview)
- [Features](#-features)
- [Architecture](#-architecture)
- [Module Descriptions](#-module-descriptions)
- [Configuration](#-configuration)
- [Framing and Timing](#-framing-and-timing)
- [Baud-Rate Generator](#-baud-rate-generator)
- [Receiver Design](#-receiver-design)
- [Repository Structure](#-repository-structure)
- [Quick Start](#-quick-start)
- [Verification](#-verification)
- [Waveform Analysis](#-waveform-analysis)
- [Synthesis](#-synthesis)
- [Web Workbench](#-web-workbench)
- [Limitations](#-limitations)
- [Roadmap](#-roadmap)
- [Tools & Technologies](#-tools--technologies)
- [License](#-license)

---

## 🔍 Overview

This project implements a full-duplex **UART (Universal Asynchronous Receiver/Transmitter)** in synthesizable Verilog-2001. It runs entirely on one system clock. Bit timing comes from synchronous clock-enable pulses (`sample_tick`) rather than derived clocks, which keeps the design free of clock-domain issues and easy to constrain in an FPGA flow.

The receiver samples each bit 16 times and uses a 3-sample majority vote at the bit midpoint. The transmitter launches the start bit on a `sample_tick` boundary so the frame never begins with a runt pulse. Both sides support configurable data width, parity, and stop bits, with an optional FIFO on each path.

The repository also includes a browser-based workbench that runs a cycle-accurate model of the design, injects faults, and exports `.vcd` waveforms.

---

## ✨ Features

- **Single clock domain**: `sample_tick` clock-enable pulses instead of generated clocks
- **Configurable framing**: 5 to 8 data bits, none, even, or odd parity, and 1 or 2 stop bits
- **Rounded baud-rate generator**: minimizes mismatch at 9600, 19200, 38400, 57600, and 115200 bps
- **Glitch-resistant receiver**: 2-FF `ASYNC_REG` synchronizer followed by 3-sample mid-bit majority voting
- **Clean TX start bit**: `tx_data` latches on `tx_start`, and the start bit launches on a `sample_tick` boundary
- **Error reporting**: flags `parity_error` and `framing_error`
- **Break handling**: suppresses repeated break-condition reports and re-arms at the stop-bit midpoint
- **Back-to-back frames**: the receiver is ready for the next start bit immediately after a stop bit
- **Optional FIFO buffering**: `USE_FIFO = 1` adds verified FWFT TX and RX FIFOs (`uart_fifo.v`)
- **Interactive workbench**: block diagram, waveform analyzer, fault injection, 21-assertion suite, and baud calculator

---

## 🧱 Architecture

```text
                        ┌─────────────────────────────────────────────┐
  clk ─────────────────►│                 baud_generator              │
  rst_n ───────────────►│   sample_tick (16× bit rate)                │
                        └───────────┬─────────────────┬───────────────┘
                                    │                 │
                                    ▼                 ▼
 tx_data ──►[ TX FIFO ]──►┌──────────────┐      ┌──────────────┐◄── uart_rx
 tx_start ─►  (optional)  │   uart_tx    │      │   uart_rx    │◄── (2-FF sync)
                          │ start/data/  │      │ majority vote│
                          │ parity/stop  │      │ mid-bit      │
                          └──────┬───────┘      └──────┬───────┘
                                 │                     │
 uart_tx ◄───────────────────────┘                     │
                                                       ▼
                                          [ RX FIFO ] (optional)
                                                       │
                                                       ▼
                                          rx_data, rx_valid,
                                          parity_error, framing_error
```

The top-level `uart_top` connects the baud generator, the optional FIFOs, the transmitter, and the receiver. The `uart_rx_sync` block sits in front of the receiver so that the asynchronous `uart_rx` pin is brought into the system clock domain safely.

> See [`UART-CONTROLLER/docs/architecture.md`](UART-CONTROLLER/docs/architecture.md) for the full port tables and datapath.

---

## 🧩 Module Descriptions

| Module | File | Role |
|---|---|---|
| `uart_top` | `rtl/uart_top.v` | Top-level integration of all blocks |
| `baud_generator` | `rtl/baud_generator.v` | Produces `sample_tick` from the system clock with rounded divider math |
| `uart_rx_sync` | `rtl/uart_rx_sync.v` | 2-FF `ASYNC_REG` synchronizer for the asynchronous RX pin |
| `uart_tx` | `rtl/uart_tx.v` | Serializer with start, data, optional parity, and stop bits |
| `uart_rx` | `rtl/uart_rx.v` | Deserializer with mid-bit majority voting and error flags |
| `uart_fifo` | `rtl/uart_fifo.v` | FWFT FIFO used for TX and RX buffering when `USE_FIFO = 1` |
| `uart_config.vh` | `rtl/uart_config.vh` | Shared localparams and helper macros (including `clog2_safe`) |

---

## ⚙️ Configuration

Parameters are set on `uart_top` at instantiation.

| Parameter | Default | Supported values | Description |
|---|---:|---|---|
| `CLK_FREQ_HZ` | `50_000_000` | `> 0` | System clock frequency (Hz) |
| `BAUD_RATE` | `115_200` | `9600` to `115200` and above | Target baud rate (bps) |
| `DATA_BITS` | `8` | `5, 6, 7, 8` | Data payload width |
| `PARITY_MODE` | `0` | `0` none, `1` even, `2` odd | Parity generation and checking |
| `STOP_BITS` | `1` | `1, 2` | Stop bit count |
| `OVERSAMPLE` | `16` | `>= 8` | Sample ticks per bit period |
| `SYNC_STAGES` | `2` | `>= 2` | Synchronizer flip-flop stages |
| `USE_FIFO` | `0` | `0, 1` | Enable TX and RX FWFT FIFOs |
| `FIFO_DEPTH` | `16` | Power of 2, `2` to `256` | Depth per FIFO when `USE_FIFO = 1` |

Example instantiation:

```verilog
uart_top #(
    .CLK_FREQ_HZ (50_000_000),
    .BAUD_RATE   (115_200),
    .DATA_BITS   (8),
    .PARITY_MODE (1),          // even parity
    .STOP_BITS   (1),
    .USE_FIFO    (1),
    .FIFO_DEPTH  (16)
) u_uart (
    .clk (clk),
    .rst_n (rst_n)
    // ... remaining ports per docs/architecture.md
);
```

---

## 🕒 Framing and Timing

A frame consists of one start bit (low), `DATA_BITS` data bits sent least-significant-bit first, an optional parity bit, and `STOP_BITS` stop bits (high).

```text
Idle  Start  D0  D1  D2  D3  D4  D5  D6  D7  Parity  Stop
 1      0    ─────────── data ──────────────   p      1
```

At `CLK_FREQ_HZ = 50 MHz` and `BAUD_RATE = 115200`, one bit lasts about 8.68 µs, or roughly 434 system clocks. Each bit is sampled 16 times, so `sample_tick` occurs about every 27 clocks.

---

## 📐 Baud-Rate Generator

The divider is computed with rounding to reduce mismatch:

$$\text{DIVISOR} = \text{round}\left(\frac{f_{\text{CLK}}}{\text{BAUD\_RATE} \times \text{OVERSAMPLE}}\right)$$

The resulting baud error is:

$$\text{Error (\%)} = \frac{\text{actual baud} - \text{target baud}}{\text{target baud}} \times 100\%$$

A UART link stays reliable when the combined error at the transmitter and receiver is within about ±1.5% per endpoint, which is the tolerance the workbench's calculator uses.

Vector widths for the divider come from `clog2_safe` in `uart_config.vh`, so the counter width stays correct across all supported clock and baud combinations.

---

## 🛡️ Receiver Design

- **Synchronization**: `uart_rx_sync` brings the asynchronous RX pin into the clock domain through two flip-flops marked `ASYNC_REG`.
- **Start detection**: a falling edge is confirmed at the bit midpoint before sampling begins.
- **Majority voting**: each bit is decided by three samples around its midpoint, which rejects short glitches.
- **Framing check**: the stop bit must be high. A low stop bit sets `framing_error`.
- **Parity check**: the received parity is compared to the expected value and sets `parity_error` on mismatch.
- **Break condition**: a long low period is reported once, and the receiver waits for the line to return high before accepting a new start bit.

---

## 📁 Repository Structure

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
│   │   ├── uart_fifo_tb.v          # FIFO unit testbench
│   │   ├── uart_tx_tb.v            # Transmitter testbench
│   │   ├── uart_rx_tb.v            # Receiver testbench
│   │   └── uart_top_tb.v           # Loopback system testbench
│   ├── simulation/
│   │   └── run_simulation.sh       # Icarus Verilog run script
│   ├── synthesis/
│   │   └── synth.ys                # Yosys synthesis and latch check
│   ├── waveforms/
│   │   └── README.md               # GTKWave setup guide
│   ├── docs/
│   │   ├── architecture.md
│   │   └── timing_analysis.md
│   ├── .gitignore
│   ├── LICENSE
│   └── README.md
└── src/                            # Interactive workbench (React + TypeScript)
```

---

## 🚀 Quick Start

### Prerequisites

| Tool | Purpose | Link |
|---|---|---|
| Icarus Verilog | Compile and simulate | [iverilog](https://steveicarus.github.io/iverilog/) |
| GTKWave | View waveforms | [gtkwave](https://gtkwave.sourceforge.net/) |
| Yosys | Synthesis and latch check (optional) | [yosyshq](https://yosyshq.net/yosys/) |
| Node.js 18+ | Run the workbench (optional) | [nodejs.org](https://nodejs.org/) |

### Simulate

```bash
cd UART-CONTROLLER
chmod +x simulation/run_simulation.sh
./simulation/run_simulation.sh
```

### View waveforms

```bash
gtkwave waveforms/uart_top_tb.vcd
```

### Synthesize

```bash
cd UART-CONTROLLER
yosys -s synthesis/synth.ys
```

---

## ✅ Verification

The project includes four testbenches, each covering one level of the design:

| Testbench | Scope |
|---|---|
| `uart_fifo_tb.v` | FIFO push, pop, full, empty, and ordering |
| `uart_tx_tb.v` | Frame format for each data width, parity, and stop-bit setting |
| `uart_rx_tb.v` | Sampling, majority voting, parity and framing errors, and break handling |
| `uart_top_tb.v` | End-to-end loopback through `uart_top`, with and without FIFOs |

### Static checks

Run on all 11 `.v` and `.vh` files:

- Balanced `begin`/`end` and `case`/`endcase` blocks
- No SystemVerilog-only system tasks such as `$fatal`
- No generated clocks

### Web workbench behavioral twin

The workbench runs 21 assertions against its TypeScript model:

| Suite | Assertions |
|---|:---:|
| TX | Frame format and parity |
| RX | Sampling, glitch rejection, and error flags |
| Loopback | End-to-end transfer |
| Baud | Divider accuracy against the tolerance limit |

### Native RTL sign-off

> **Status:** native `iverilog`, `vvp`, `gtkwave`, and `yosys` have **not** been run in the authoring environment, so no simulator or synthesis logs are included. Run the commands above locally, then add the pass results here before citing them.

---

## 📈 Waveform Analysis

Open `waveforms/uart_top_tb.vcd` in GTKWave and check:

| Signal | What to check |
|---|---|
| `uart_tx` | Start bit low, data LSB first, parity and stop bits correct |
| `sample_tick` | About 16 pulses per bit period |
| `uart_rx` and synchronized RX | Synchronized version lags the pin by two clocks |
| `rx_valid` | Pulses once per received frame |
| `parity_error`, `framing_error` | Stay low in clean loopback and go high only under injected faults |

Setup guide: [`UART-CONTROLLER/waveforms/README.md`](UART-CONTROLLER/waveforms/README.md)

---

## 🧪 Synthesis

Synthesis has not been run yet. No LUT count, flip-flop count, Fmax, or timing slack is claimed. The workbench's timing calculator is an analytical divider model and does not replace a Yosys run.

```bash
yosys -s UART-CONTROLLER/synthesis/synth.ys
```

Results will be added after the run.

---

## 🌐 Web Workbench

The workbench is a React, TypeScript, and Vite app with these views:

- **Overview**: clickable block diagram of `uart_top`, TX and RX FSM summaries, and design notes
- **Simulator and waveform analyzer**: configurable frame format, ASCII or hex payloads, back-to-back bursts, fault injection (parity bit flip, bad stop bit, 2-tick RX glitch, mid-frame reset), zoomable timing viewer with cursor, decoded RX table, and `.vcd` export
- **Verification**: 21 deterministic assertions and copyable native EDA commands
- **Timing calculator**: live divider matrix and error chart against the ±1.5% tolerance
- **Repository browser**: syntax-highlighted source, per-file copy and save, and a zero-dependency `.zip` export of `UART-CONTROLLER/`

```bash
npm install
npm run dev      # development server
npm run build    # production build
npm run lint     # TypeScript check (tsc --noEmit)
```

---

## ⚠️ Limitations

- Fixed single-clock design. No support for clock-domain crossing between TX and RX clocks.
- Fixed-length framing only. No support for 9-bit data or mark and space parity.
- The workbench models the RTL in TypeScript. It does not replace running the Verilog through Icarus Verilog.
- Native simulation, Yosys synthesis, and FPGA hardware testing are not recorded yet.

---

## 🗺️ Roadmap

- [ ] Record native `iverilog` results for all four testbenches
- [ ] Run Yosys synthesis and publish utilization and timing numbers
- [ ] Add a hardware loopback test on an FPGA board
- [ ] Add RTS and CTS hardware flow control
- [ ] Add a 9-bit data mode for multiprocessor communication
- [ ] Add SystemVerilog Assertions for framing and sampling properties

---

## 🛠️ Tools & Technologies

- **HDL**: Verilog-2001 (IEEE 1364-2001)
- **Simulation and waveforms**: Icarus Verilog, GTKWave
- **Synthesis**: Yosys
- **Workbench**: React, TypeScript, Vite

---

## 📜 License

This project is licensed under the MIT License. See [`UART-CONTROLLER/LICENSE`](UART-CONTROLLER/LICENSE) for details.

---
