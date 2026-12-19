// ============================================================================
// Module      : uart_tx
// Description : Parameterized UART Transmitter with configurable data width
//               (5..8 bits), parity mode (0=NONE, 1=EVEN, 2=ODD), stop bits
//               (1 or 2), LSB-first shifting, and zero-runt start-bit timing.
//               Synchronizes start-bit launch to sample_tick so every bit
//               (including START) spans exactly OVERSAMPLE sample ticks.
// Standard    : Synthesizable Verilog-2001
// ============================================================================

module uart_tx #(
    parameter integer DATA_BITS   = 8,
    parameter integer PARITY_MODE = 0,  // 0: None, 1: Even, 2: Odd
    parameter integer STOP_BITS   = 1,  // 1 or 2
    parameter integer OVERSAMPLE  = 16
) (
    input  wire                 clk,
    input  wire                 rst,
    input  wire                 tx_en,
    input  wire                 sample_tick,
    input  wire                 tx_start,
    input  wire [DATA_BITS-1:0] tx_data,
    output reg                  tx,
    output wire                 tx_busy,
    output reg                  tx_done,
    output wire [2:0]           tx_state
);

    // State encoding (binary for compact FPGA LUT mapping)
    localparam [2:0] ST_IDLE   = 3'd0;
    localparam [2:0] ST_START  = 3'd1;
    localparam [2:0] ST_DATA   = 3'd2;
    localparam [2:0] ST_PARITY = 3'd3;
    localparam [2:0] ST_STOP   = 3'd4;

    function integer clog2_safe;
        input integer value;
        integer v;
        begin
            v = value - 1;
            if (v <= 0) begin
                clog2_safe = 1;
            end else begin
                clog2_safe = 0;
                while (v > 0) begin
                    v = v >> 1;
                    clog2_safe = clog2_safe + 1;
                end
            end
        end
    endfunction

    localparam integer OS_W   = clog2_safe(OVERSAMPLE);
    localparam integer BIT_W  = clog2_safe(DATA_BITS);
    localparam integer STOP_W = clog2_safe(STOP_BITS);

    localparam [OS_W-1:0]   OS_MAX   = OVERSAMPLE - 1;
    localparam [BIT_W-1:0]  BIT_MAX  = DATA_BITS - 1;
    localparam [STOP_W-1:0] STOP_MAX = STOP_BITS - 1;

    reg [2:0]           state;
    reg                 tx_pending;
    reg [DATA_BITS-1:0] shift_reg;
    reg                 parity_bit;
    reg [OS_W-1:0]      os_cnt;
    reg [BIT_W-1:0]     bit_idx;
    reg [STOP_W-1:0]    stop_idx;

    // Parity helper function (combinational reduction)
    function calc_parity;
        input [DATA_BITS-1:0] data_in;
        begin
            if (PARITY_MODE == 1) begin
                // Even parity: total number of 1s (data + parity) is even
                calc_parity = ^data_in;
            end else if (PARITY_MODE == 2) begin
                // Odd parity: total number of 1s (data + parity) is odd
                calc_parity = ~(^data_in);
            end else begin
                calc_parity = 1'b0;
            end
        end
    endfunction

    // synthesis translate_off
    initial begin
        if (DATA_BITS < 5 || DATA_BITS > 8) begin
            $display("FATAL [uart_tx]: DATA_BITS (%0d) must be between 5 and 8.", DATA_BITS);
            $finish;
        end
        if (PARITY_MODE < 0 || PARITY_MODE > 2) begin
            $display("FATAL [uart_tx]: PARITY_MODE (%0d) must be 0 (NONE), 1 (EVEN), or 2 (ODD).", PARITY_MODE);
            $finish;
        end
        if (STOP_BITS < 1 || STOP_BITS > 2) begin
            $display("FATAL [uart_tx]: STOP_BITS (%0d) must be 1 or 2.", STOP_BITS);
            $finish;
        end
        if (OVERSAMPLE < 8) begin
            $display("FATAL [uart_tx]: OVERSAMPLE (%0d) must be >= 8.", OVERSAMPLE);
            $finish;
        end
    end
    // synthesis translate_on

    assign tx_busy  = (state != ST_IDLE) || tx_pending;
    assign tx_state = state;

    always @(posedge clk) begin
        if (rst) begin
            state      <= ST_IDLE;
            tx_pending <= 1'b0;
            shift_reg  <= {DATA_BITS{1'b0}};
            parity_bit <= 1'b0;
            os_cnt     <= {OS_W{1'b0}};
            bit_idx    <= {BIT_W{1'b0}};
            stop_idx   <= {STOP_W{1'b0}};
            tx         <= 1'b1; // Idle high (mark)
            tx_done    <= 1'b0;
        end else begin
            tx_done <= 1'b0; // Single-cycle completion pulse

            case (state)
                ST_IDLE: begin
                    tx       <= 1'b1;
                    os_cnt   <= {OS_W{1'b0}};
                    bit_idx  <= {BIT_W{1'b0}};
                    stop_idx <= {STOP_W{1'b0}};

                    if (!tx_pending && tx_en && tx_start) begin
                        // Latch caller data immediately so tx_data need not be held.
                        shift_reg  <= tx_data;
                        parity_bit <= calc_parity(tx_data);
                        if (sample_tick) begin
                            tx         <= 1'b0; // Start bit (space)
                            tx_pending <= 1'b0;
                            state      <= ST_START;
                        end else begin
                            // Defer launch to next sample_tick to prevent runt start bits.
                            tx_pending <= 1'b1;
                        end
                    end else if (tx_pending && sample_tick) begin
                        tx_pending <= 1'b0;
                        tx         <= 1'b0;
                        state      <= ST_START;
                    end
                end

                ST_START: begin
                    tx <= 1'b0;
                    if (sample_tick) begin
                        if (os_cnt == OS_MAX) begin
                            os_cnt    <= {OS_W{1'b0}};
                            bit_idx   <= {BIT_W{1'b0}};
                            tx        <= shift_reg[0]; // LSB first
                            shift_reg <= {1'b0, shift_reg[DATA_BITS-1:1]};
                            state     <= ST_DATA;
                        end else begin
                            os_cnt <= os_cnt + 1'b1;
                        end
                    end
                end

                ST_DATA: begin
                    if (sample_tick) begin
                        if (os_cnt == OS_MAX) begin
                            os_cnt <= {OS_W{1'b0}};
                            if (bit_idx == BIT_MAX) begin
                                if (PARITY_MODE != 0) begin
                                    tx    <= parity_bit;
                                    state <= ST_PARITY;
                                end else begin
                                    tx       <= 1'b1;
                                    stop_idx <= {STOP_W{1'b0}};
                                    state    <= ST_STOP;
                                end
                            end else begin
                                bit_idx   <= bit_idx + 1'b1;
                                tx        <= shift_reg[0];
                                shift_reg <= {1'b0, shift_reg[DATA_BITS-1:1]};
                            end
                        end else begin
                            os_cnt <= os_cnt + 1'b1;
                        end
                    end
                end

                ST_PARITY: begin
                    if (sample_tick) begin
                        if (os_cnt == OS_MAX) begin
                            os_cnt   <= {OS_W{1'b0}};
                            tx       <= 1'b1;
                            stop_idx <= {STOP_W{1'b0}};
                            state    <= ST_STOP;
                        end else begin
                            os_cnt <= os_cnt + 1'b1;
                        end
                    end
                end

                ST_STOP: begin
                    tx <= 1'b1;
                    if (sample_tick) begin
                        if (os_cnt == OS_MAX) begin
                            os_cnt <= {OS_W{1'b0}};
                            if (stop_idx == STOP_MAX) begin
                                tx_done <= 1'b1;
                                // Seamless back-to-back launch if tx_start is active
                                if (tx_en && tx_start) begin
                                    shift_reg  <= tx_data;
                                    parity_bit <= calc_parity(tx_data);
                                    bit_idx    <= {BIT_W{1'b0}};
                                    stop_idx   <= {STOP_W{1'b0}};
                                    tx         <= 1'b0;
                                    state      <= ST_START;
                                end else begin
                                    state <= ST_IDLE;
                                end
                            end else begin
                                stop_idx <= stop_idx + 1'b1;
                            end
                        end else begin
                            os_cnt <= os_cnt + 1'b1;
                        end
                    end
                end

                default: begin
                    state      <= ST_IDLE;
                    tx_pending <= 1'b0;
                    tx         <= 1'b1;
                    tx_done    <= 1'b0;
                end
            endcase
        end
    end

endmodule
