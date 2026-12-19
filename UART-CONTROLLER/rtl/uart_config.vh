// ============================================================================
// File        : uart_config.vh
// Description : Shared UART configuration constants and helper definitions.
//               Compatible with Verilog-2001 (Icarus Verilog / Yosys).
// ============================================================================

`ifndef UART_CONFIG_VH
`define UART_CONFIG_VH

// Parity mode encodings
`define UART_PARITY_NONE  0
`define UART_PARITY_EVEN  1
`define UART_PARITY_ODD   2

// Standard baud rate presets (bps)
`define UART_BAUD_9600    9600
`define UART_BAUD_19200   19200
`define UART_BAUD_38400   38400
`define UART_BAUD_57600   57600
`define UART_BAUD_115200  115200

// Default architectural parameters
`define UART_DEFAULT_CLK_HZ     50000000
`define UART_DEFAULT_BAUD       115200
`define UART_DEFAULT_DATA_BITS  8
`define UART_DEFAULT_STOP_BITS  1
`define UART_DEFAULT_OVERSAMPLE 16

`endif
