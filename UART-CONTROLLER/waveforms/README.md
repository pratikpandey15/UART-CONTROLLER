# Waveforms

Running `./simulation/run_simulation.sh` generates VCD files in this directory:

- `uart_fifo_tb.vcd` — FIFO push/pop, wrap-around, overflow, underflow, simultaneous R/W
- `uart_tx_tb.vcd` — Transmitter 8N1, 8E1, 8O2 frames and back-to-back burst
- `uart_rx_tb.vcd` — Receiver valid frame, glitch rejection, parity/framing errors, mid-frame reset
- `uart_top_tb.vcd` — Full-duplex loopback across 8N1, 7O2, and FIFO-buffered 8E1

## Inspecting with GTKWave

```bash
gtkwave waveforms/uart_top_tb.vcd
```

Recommended signal group order:

1. `clk`, `rst`
2. `stick_8n1` (`sample_tick`), `btick_8n1` (`baud_tick`)
3. `start_8n1`, `txd_8n1[7:0]`, `tx_8n1`, `busy_8n1`, `done_8n1`, `tstate_8n1[2:0]`
4. `rsync_8n1`, `rxd_8n1[7:0]`, `valid_8n1`, `rbusy_8n1`, `perr_8n1`, `ferr_8n1`, `rstate_8n1[2:0]`

Tip: Set `txd_8n1` and `rxd_8n1` radix to **Hexadecimal**, and set `tstate_8n1`/`rstate_8n1` radix to **Decimal** (`0=IDLE, 1=START, 2=DATA, 3=PARITY, 4=STOP`).
