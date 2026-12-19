// ============================================================================
// Module      : uart_top
// Description : Top-level parameterized UART Controller integrating:
//               - baud_generator (single-clock-domain 16x sample_tick)
//               - uart_rx_sync   (2-FF metastability synchronizer)
//               - uart_tx        (LSB-first TX FSM with parity & stop bits)
//               - uart_rx        (Majority-voting RX FSM with error detection)
//               - uart_fifo      (optional TX/RX FIFOs when USE_FIFO == 1)
// Standard    : Synthesizable Verilog-2001
// ============================================================================

module uart_top #(
    parameter integer CLK_FREQ_HZ = 50_000_000,
    parameter integer BAUD_RATE   = 115_200,
    parameter integer DATA_BITS   = 8,
    parameter integer PARITY_MODE = 0,  // 0: None, 1: Even, 2: Odd
    parameter integer STOP_BITS   = 1,  // 1 or 2
    parameter integer OVERSAMPLE  = 16,
    parameter integer SYNC_STAGES = 2,
    parameter integer USE_FIFO    = 0,  // 0: Direct handshake, 1: Buffered FIFOs
    parameter integer FIFO_DEPTH  = 16
) (
    input  wire                 clk,
    input  wire                 rst,
    input  wire                 tx_en,
    input  wire                 rx_en,

    // Transmit interface
    input  wire                 tx_start,
    input  wire [DATA_BITS-1:0] tx_data,
    output wire                 tx,
    output wire                 tx_busy,
    output wire                 tx_done,

    // Receive interface
    input  wire                 rx,
    input  wire                 rx_rd_en,      // Used when USE_FIFO == 1
    output wire [DATA_BITS-1:0] rx_data,
    output wire                 rx_valid,
    output wire                 rx_busy,
    output wire                 parity_error,
    output wire                 framing_error,

    // Optional FIFO status flags (constant 0/1 when USE_FIFO == 0)
    output wire                 tx_fifo_full,
    output wire                 rx_fifo_empty,
    output wire                 rx_overrun,

    // Observability / verification signals
    output wire                 sample_tick,
    output wire                 baud_tick,
    output wire                 rx_sync_out,
    output wire [2:0]           tx_state,
    output wire [2:0]           rx_state
);

    wire                 tx_core_start;
    wire [DATA_BITS-1:0] tx_core_data;
    wire                 tx_core_busy;
    wire [DATA_BITS-1:0] rx_core_data;
    wire                 rx_core_valid;

    // Shared free-running oversampling baud generator
    baud_generator #(
        .CLK_FREQ_HZ (CLK_FREQ_HZ),
        .BAUD_RATE   (BAUD_RATE),
        .OVERSAMPLE  (OVERSAMPLE)
    ) u_baud_gen (
        .clk         (clk),
        .rst         (rst),
        .enable      (tx_en || rx_en),
        .sample_tick (sample_tick),
        .baud_tick   (baud_tick)
    );

    // Synchronize asynchronous external RX line into clk domain
    uart_rx_sync #(
        .STAGES (SYNC_STAGES)
    ) u_rx_sync (
        .clk      (clk),
        .rst      (rst),
        .rx_async (rx),
        .rx_sync  (rx_sync_out)
    );

    // UART Transmitter
    uart_tx #(
        .DATA_BITS   (DATA_BITS),
        .PARITY_MODE (PARITY_MODE),
        .STOP_BITS   (STOP_BITS),
        .OVERSAMPLE  (OVERSAMPLE)
    ) u_uart_tx (
        .clk         (clk),
        .rst         (rst),
        .tx_en       (tx_en),
        .sample_tick (sample_tick),
        .tx_start    (tx_core_start),
        .tx_data     (tx_core_data),
        .tx          (tx),
        .tx_busy     (tx_core_busy),
        .tx_done     (tx_done),
        .tx_state    (tx_state)
    );

    // UART Receiver
    uart_rx #(
        .DATA_BITS   (DATA_BITS),
        .PARITY_MODE (PARITY_MODE),
        .STOP_BITS   (STOP_BITS),
        .OVERSAMPLE  (OVERSAMPLE)
    ) u_uart_rx (
        .clk           (clk),
        .rst           (rst),
        .rx_en         (rx_en),
        .sample_tick   (sample_tick),
        .rx_sync       (rx_sync_out),
        .rx_data       (rx_core_data),
        .rx_valid      (rx_core_valid),
        .rx_busy       (rx_busy),
        .parity_error  (parity_error),
        .framing_error (framing_error),
        .rx_state      (rx_state)
    );

    // Direct handshake vs. FIFO-buffered datapath
    generate
        if (USE_FIFO == 0) begin : gen_direct
            assign tx_core_start = tx_start;
            assign tx_core_data  = tx_data;
            assign tx_busy       = tx_core_busy;

            assign rx_data       = rx_core_data;
            assign rx_valid      = rx_core_valid;

            assign tx_fifo_full  = 1'b0;
            assign rx_fifo_empty = !rx_core_valid;
            assign rx_overrun    = 1'b0;
        end else begin : gen_fifo
            wire                 tx_fifo_empty;
            wire [DATA_BITS-1:0] tx_fifo_rdata;
            wire                 tx_fifo_pop;
            wire                 tx_fifo_ovf;
            wire                 tx_fifo_udf;
            wire                 rx_fifo_full;
            wire                 rx_fifo_udf;

            localparam integer FIFO_ADDR_W =
                (FIFO_DEPTH <= 2)   ? 1 :
                (FIFO_DEPTH <= 4)   ? 2 :
                (FIFO_DEPTH <= 8)   ? 3 :
                (FIFO_DEPTH <= 16)  ? 4 :
                (FIFO_DEPTH <= 32)  ? 5 :
                (FIFO_DEPTH <= 64)  ? 6 :
                (FIFO_DEPTH <= 128) ? 7 : 8;

            // Pop from TX FIFO whenever TX core is idle and data is queued
            assign tx_fifo_pop   = tx_en && !tx_core_busy && !tx_fifo_empty;
            assign tx_core_start = tx_fifo_pop;
            assign tx_core_data  = tx_fifo_rdata;
            assign tx_busy       = tx_core_busy || !tx_fifo_empty;

            uart_fifo #(
                .DATA_WIDTH (DATA_BITS),
                .ADDR_W     (FIFO_ADDR_W)
            ) u_tx_fifo (
                .clk       (clk),
                .rst       (rst),
                .wr_en     (tx_start),
                .wr_data   (tx_data),
                .rd_en     (tx_fifo_pop),
                .rd_data   (tx_fifo_rdata),
                .full      (tx_fifo_full),
                .empty     (tx_fifo_empty),
                .count     (),
                .overflow  (tx_fifo_ovf),
                .underflow (tx_fifo_udf)
            );

            uart_fifo #(
                .DATA_WIDTH (DATA_BITS),
                .ADDR_W     (FIFO_ADDR_W)
            ) u_rx_fifo (
                .clk       (clk),
                .rst       (rst),
                .wr_en     (rx_core_valid),
                .wr_data   (rx_core_data),
                .rd_en     (rx_rd_en),
                .rd_data   (rx_data),
                .full      (rx_fifo_full),
                .empty     (rx_fifo_empty),
                .count     (),
                .overflow  (rx_overrun),
                .underflow (rx_fifo_udf)
            );

            assign rx_valid = !rx_fifo_empty;
        end
    endgenerate

endmodule
