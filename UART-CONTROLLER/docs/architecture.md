# UART Controller Architecture

## 1. Design Philosophy

This controller uses a **single synchronous clock domain** (`clk`). Rather than generating divided clocks (which complicate static timing analysis, introduce skew, and create unnecessary clock-domain crossings), `baud_generator` emits a 1-cycle synchronous clock-enable pulse (`sample_tick`) at `OVERSAMPLE * BAUD_RATE` (default `16x`).

## 2. System Block Diagram

```text
                                 +------------------------------------------+
                                 |                uart_top                  |
                                 |                                          |
  clk, rst --------------------->|  +----------------+                      |
  tx_en, rx_en ----------------->|  | baud_generator |--- sample_tick ----->|---> to TX & RX
                                 |  +----------------+--- baud_tick (obs)   |
                                 |                                          |
  tx_start ----->[opt TX FIFO]-->|  +----------------+                      |
  tx_data[N-1:0] --------------->|  |    uart_tx     |--------------------->|---> tx (serial out)
  tx_busy <----------------------|  +----------------+--- tx_done           |
                                 |                                          |
                                 |  +----------------+   +---------------+  |
  rx (async) ------------------->|  |  uart_rx_sync  |-->|    uart_rx    |  |---> rx_data[N-1:0]
                                 |  |  (2-FF ASYNC)  |   | (3-pt vote)   |  |---> rx_valid (or FIFO)
                                 |  +----------------+   +---------------+  |---> parity_error
                                 |                                          |---> framing_error
                                 +------------------------------------------+
```

## 3. Module Hierarchy and Responsibilities

| Module | File | Responsibility |
| --- | --- | --- |
| `uart_top` | `rtl/uart_top.v` | Top-level integration, parameter pass-through, optional `USE_FIFO` wrapper |
| `baud_generator` | `rtl/baud_generator.v` | Rounded integer divider producing `16x sample_tick` and `1x baud_tick` |
| `uart_rx_sync` | `rtl/uart_rx_sync.v` | Parameterized N-stage (`>=2`) flip-flop synchronizer resetting high |
| `uart_tx` | `rtl/uart_tx.v` | LSB-first transmitter FSM with deferred `sample_tick` launch and zero-bubble back-to-back support |
| `uart_rx` | `rtl/uart_rx.v` | Falling-edge detector, 3-sample majority voter, parity/framing checks, break guard |
| `uart_fifo` | `rtl/uart_fifo.v` | Optional FWFT synchronous power-of-two FIFO (`DEPTH = 2^ADDR_W`) |
| `uart_config.vh` | `rtl/uart_config.vh` | Shared Verilog-2001 macro definitions for parity modes and presets |

## 4. TX State Machine

States: `ST_IDLE (0)`, `ST_START (1)`, `ST_DATA (2)`, `ST_PARITY (3)`, `ST_STOP (4)`.

1. **ST_IDLE**: Holds `tx = 1'b1`. When `tx_en && tx_start`, immediately latches `tx_data` and computes `parity_bit`. If `sample_tick` is high on the same cycle, launches `ST_START` immediately; otherwise sets `tx_pending = 1'b1` and waits for the next `sample_tick`. This guarantees zero runt start bits.
2. **ST_START**: Drives `tx = 1'b0` for exactly `OVERSAMPLE` sample ticks, then transitions to `ST_DATA` outputting `shift_reg[0]`.
3. **ST_DATA**: Shifts `DATA_BITS` (5..8) bits LSB-first, each lasting `OVERSAMPLE` sample ticks. Transitions to `ST_PARITY` when `PARITY_MODE != 0`, otherwise directly to `ST_STOP`.
4. **ST_PARITY**: Drives pre-computed even (`^data`) or odd (`~^data`) parity bit for `OVERSAMPLE` ticks.
5. **ST_STOP**: Drives `tx = 1'b1` for `STOP_BITS` (1 or 2) bit periods. On completion of the final stop bit, asserts 1-cycle `tx_done`. If `tx_en && tx_start` is asserted, latches new data and enters `ST_START` immediately (zero dead time).

## 5. RX State Machine and Asynchronous Synchronization

### Why Synchronize `rx`?
The external serial line `rx` transitions asynchronously relative to `clk`. Sampling it directly in the RX FSM violates flip-flop setup/hold windows and causes metastability, which can corrupt FSM state bits or produce inconsistent values across multiple downstream fanout gates. `uart_rx_sync` passes `rx` through at least two flip-flops tagged `(* ASYNC_REG = "TRUE" *)` that reset to `1'b1` (idle mark).

### Mid-Bit 3-Sample Majority Voting
States: `ST_IDLE (0)`, `ST_START (1)`, `ST_DATA (2)`, `ST_PARITY (3)`, `ST_STOP (4)`.

- Falling edge (`rx_sync_prev && !rx_sync`) in `ST_IDLE` enters `ST_START`.
- **Start validation**: Samples `rx_sync` at ticks `OS/2 - 2`, `OS/2 - 1`, `OS/2` (`6, 7, 8` for `OS = 16`, spanning roughly `0.44..0.56` bit time). A 3-point majority vote must be `0`; otherwise the transition is rejected as a glitch and the FSM returns to `ST_IDLE`.
- **Data / Parity / Stop**: Each subsequent bit counts `0..OS-1` ticks from the previous vote and applies majority voting at ticks `OS-3`, `OS-2`, `OS-1` (`13, 14, 15`), landing squarely at `k.44..k.56` of every bit.
- **Back-to-back margin**: After voting the final stop bit at `N.56` bit time, `uart_rx` immediately emits `rx_data`, `rx_valid`, `parity_error`, and `framing_error`, and returns to `ST_IDLE` roughly `0.44` bit periods before the next start edge can arrive.
- **Break recovery**: If a stop bit fails (`voted_bit == 0`) and `rx_sync` remains low, `wait_idle_high` blocks re-triggering until the line returns high, preventing repeated false framing-error pulses on a held-low break condition.

## 6. Key Design Trade-Offs

- **Rounded divider vs. phase accumulator**: Integer rounding achieves `< 0.5%` error on standard 50 MHz FPGA clocks for 9600..115200 baud with minimal LUTs and zero phase jitter. Higher-frequency systems or odd crystal frequencies can upgrade `baud_generator` to a fractional NCO/accumulator if needed.
- **Synchronous reset (`rst`)**: Chosen for clean static timing, predictable FPGA FF inference, and glitch-free recovery. Every sequential block resets deterministically on `posedge clk`.
- **Binary FSM encoding**: Compact and portable; Yosys and FPGA vendor tools can automatically re-encode to one-hot during synthesis.
