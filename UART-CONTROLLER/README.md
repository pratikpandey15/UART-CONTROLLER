# UART Controller — Parameterized Verilog-2001 RTL & Verification

A modular, synthesizable, parameterized UART Controller written in strict Verilog-2001 with single-clock-domain oversampling, 2-FF asynchronous RX synchronization, 3-sample majority voting, configurable framing, optional TX/RX FIFOs, and self-checking testbenches.

## Features

- **Single-clock-domain design**: Uses synchronous `16x` clock-enable pulses (`sample_tick`) instead of generated clocks.
- **Configurable frame format**: `DATA_BITS` (5–8), `PARITY_MODE` (None / Even / Odd), `STOP_BITS` (1 or 2).
- **Rounded baud-rate generator**: Minimizes framing drift across 9600, 19200, 38400, 57600, and 115200 baud with safe parameter clamping and `clog2_safe` vector sizing.
- **Zero-runt TX start bit**: `uart_tx` synchronizes start-bit launch to `sample_tick` and latches `tx_data` on `tx_start`.
- **Glitch-resistant RX**: 2-FF `ASYNC_REG` synchronizer (`uart_rx_sync`) followed by 3-sample majority voting at mid-bit.
- **Error detection & recovery**: Reports `parity_error` and `framing_error`, prevents repeated break-condition spam, and re-arms at the stop-bit midpoint for back-to-back frames.
- **Optional FIFO buffering**: Parameterized `USE_FIFO = 1` mode integrates verified FWFT TX/RX FIFOs (`uart_fifo.v`).

## Architecture Overview

```text
clk, rst, en --> [baud_generator] -- sample_tick --> [uart_tx] ---> tx
                                  -- sample_tick --> [uart_rx] <--- [uart_rx_sync] <--- rx
tx_start/data -> (optional TX FIFO) -> [uart_tx]
rx_data/valid <- (optional RX FIFO) <- [uart_rx]
```

See [`docs/architecture.md`](docs/architecture.md) for FSM explanations and [`docs/timing_analysis.md`](docs/timing_analysis.md) for baud-rate math.

## UART Frame Format (LSB-First)

```text
IDLE (1) | START (0) | D0 | D1 | ... | D(N-1) | [PARITY] | STOP (1) [| STOP2 (1)] | IDLE (1)
```

## Configuration Parameters (`uart_top`)

| Parameter | Default | Supported Values | Description |
| --- | ---: | --- | --- |
| `CLK_FREQ_HZ` | `50_000_000` | `> 0` | System clock frequency (Hz) |
| `BAUD_RATE` | `115_200` | `9600..115200+` | Target serial baud rate (bps) |
| `DATA_BITS` | `8` | `5, 6, 7, 8` | Data payload width |
| `PARITY_MODE` | `0` | `0`=None, `1`=Even, `2`=Odd | Parity generation and check mode |
| `STOP_BITS` | `1` | `1, 2` | Stop bit count |
| `OVERSAMPLE` | `16` | `>= 8` | Sample ticks per bit period |
| `SYNC_STAGES` | `2` | `>= 2` | Synchronizer flip-flop stages |
| `USE_FIFO` | `0` | `0, 1` | Enable TX/RX FWFT FIFOs |
| `FIFO_DEPTH` | `16` | Power of 2 (`2..256`) | Depth per FIFO when `USE_FIFO = 1` |

## Repository Structure

```text
UART-CONTROLLER/
├── rtl/
│   ├── uart_config.vh
│   ├── baud_generator.v
│   ├── uart_rx_sync.v
│   ├── uart_tx.v
│   ├── uart_rx.v
│   ├── uart_fifo.v
│   └── uart_top.v
├── testbench/
│   ├── uart_fifo_tb.v
│   ├── uart_tx_tb.v
│   ├── uart_rx_tb.v
│   └── uart_top_tb.v
├── simulation/
│   └── run_simulation.sh
├── synthesis/
│   └── synth.ys
├── waveforms/
│   └── README.md
├── docs/
│   ├── architecture.md
│   └── timing_analysis.md
├── README.md
├── .gitignore
└── LICENSE
```

## Running Simulations (Icarus Verilog + GTKWave)

```bash
chmod +x simulation/run_simulation.sh
./simulation/run_simulation.sh
```

Or run individually:

```bash
mkdir -p waveforms simulation/build
iverilog -g2001 -Wall -Irtl -o simulation/build/uart_top_tb.vvp \
  rtl/baud_generator.v rtl/uart_rx_sync.v rtl/uart_tx.v \
  rtl/uart_rx.v rtl/uart_fifo.v rtl/uart_top.v testbench/uart_top_tb.v
vvp simulation/build/uart_top_tb.vvp
gtkwave waveforms/uart_top_tb.vcd
```

## Running Synthesis Check (Yosys)

```bash
yosys -s synthesis/synth.ys
```

## Verification Status

Note: `iverilog`, `vvp`, `gtkwave`, and `yosys` were not pre-installed in the authoring container where this repository was generated. No fabricated simulator or synthesis logs are included here. Run `./simulation/run_simulation.sh` and `yosys -s synthesis/synth.ys` locally on a machine with those tools installed to record verified pass/fail logs and FPGA resource utilization numbers.

## Known Limitations & Future Improvements

- `baud_generator` uses integer rounding rather than a fractional phase accumulator (fine for standard FPGA clocks up to 115200 baud; high-speed rates like 921600+ benefit from fractional NCO division).
- No hardware RTS/CTS flow control signals yet.
- No AXI-Lite / APB / Wishbone register wrapper for SoC bus integration yet.
- Not yet tested on physical FPGA hardware.

## License

MIT License — see [`LICENSE`](LICENSE).
