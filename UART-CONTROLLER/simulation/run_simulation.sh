#!/usr/bin/env bash
set -euo pipefail

# Compile and run all self-checking UART Controller testbenches with Icarus Verilog.
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

mkdir -p waveforms simulation/build

RTL_FILES=(
  rtl/baud_generator.v
  rtl/uart_rx_sync.v
  rtl/uart_tx.v
  rtl/uart_rx.v
  rtl/uart_fifo.v
  rtl/uart_top.v
)

run_tb() {
  local tb_name="$1"
  echo "------------------------------------------------------------"
  echo "Compiling ${tb_name}..."
  iverilog -g2001 -Wall -Irtl -o "simulation/build/${tb_name}.vvp" "${RTL_FILES[@]}" "testbench/${tb_name}.v"
  echo "Simulating ${tb_name}..."
  local log_file="simulation/build/${tb_name}.log"
  vvp "simulation/build/${tb_name}.vvp" | tee "${log_file}"
  if ! grep -q ", 0 FAILED" "${log_file}"; then
    echo "ERROR: ${tb_name} reported failures!"
    exit 1
  fi
}

run_tb uart_fifo_tb
run_tb uart_tx_tb
run_tb uart_rx_tb
run_tb uart_top_tb

echo "------------------------------------------------------------"
echo "All simulations completed. VCD waveforms written to waveforms/"
echo "Open in GTKWave, e.g.: gtkwave waveforms/uart_top_tb.vcd"
