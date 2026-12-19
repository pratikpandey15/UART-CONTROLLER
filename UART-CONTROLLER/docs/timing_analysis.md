# Baud Rate Calculation and Timing Analysis

## 1. Oversampling Divider Formula

With oversampling factor `OVERSAMPLE = 16`, the target tick frequency is:

```text
f_tick_target = BAUD_RATE * OVERSAMPLE
```

Using nearest-integer rounding minimizes maximum timing error compared to floor truncation:

```text
SAMPLE_DIV = floor((CLK_FREQ_HZ + f_tick_target / 2) / f_tick_target)
actual_baud = CLK_FREQ_HZ / (SAMPLE_DIV * OVERSAMPLE)
error_pct   = ((actual_baud - BAUD_RATE) / BAUD_RATE) * 100%
```

## 2. Standard 50 MHz FPGA Clock Table (OVERSAMPLE = 16)

| Target Baud | Target Tick (Hz) | Exact Ratio | Rounded `SAMPLE_DIV` | Counter Width | Actual Baud (bps) | Error (%) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 9600 | 153,600 | 325.521 | 326 | 9 bits | 9,585.89 | -0.147% |
| 19200 | 307,200 | 162.760 | 163 | 8 bits | 19,171.78 | -0.147% |
| 38400 | 614,400 | 81.380 | 81 | 7 bits | 38,580.25 | +0.469% |
| 57600 | 921,600 | 54.253 | 54 | 6 bits | 57,870.37 | +0.469% |
| 115200 | 1,843,200 | 27.127 | 27 | 5 bits | 115,740.74 | +0.469% |

## 3. Cumulative Frame Drift Tolerance

In asynchronous serial communication, the receiver re-synchronizes only at the falling edge of the start bit. Over a 10-bit frame (`8N1`: 1 start + 8 data + 1 stop) or 12-bit frame (`8E2`), timing drift must stay well inside `±0.5` bit time so the final stop-bit majority window (`0.44..0.56` bit) samples accurately.

- Worst-case allowed combined mismatch for `8N1` (sampled at `9.5` bit times from start edge with `±1/16` falling-edge quantization): roughly `±3.5%` total clock error (`±1.75%` per endpoint).
- With rounded divider error of `+0.469%` at `50 MHz / 115200`, cumulative drift at the `8N1` stop bit is `9.5 * 0.469% = 4.46%` of one bit period — leaving massive timing margin.

## 4. Zero-Runt Start Bit Justification

A common RTL bug connects `uart_tx` to a free-running `1x baud_tick`. If `tx_start` asserts 1 clock cycle before `baud_tick`, the start bit lasts only 1 clock cycle instead of 1 bit period, corrupting the entire frame.

In this design:
- `baud_generator` keeps `sample_tick` free-running so TX and RX stay completely independent in full-duplex operation.
- `uart_tx` waits for the next `sample_tick` to enter `ST_START`, then counts `OVERSAMPLE` ticks per bit.
- Maximum start-to-pin latency is `1/16` bit period (`0.54 µs` at 115200 baud), and **every bit width is exact**.

## 5. Invalid Configuration Guards

`baud_generator` clamps `SAMPLE_DIV >= 1` and enforces `clog2_safe >= 1` to guarantee synthesizable non-zero vector widths. Simulation-only `initial` checks flag `CLK_FREQ_HZ <= 0`, `BAUD_RATE <= 0`, `OVERSAMPLE < 8`, or `CLK_FREQ_HZ < BAUD_RATE * OVERSAMPLE`.
