// ============================================================================
// Module      : uart_rx
// Description : Parameterized UART Receiver with falling-edge start detection,
//               mid-bit 3-sample majority voting for noise/glitch rejection,
//               LSB-first reconstruction, optional parity check, 1/2 stop-bit
//               validation, break-condition protection, and back-to-back frame
//               re-arming on the final stop-bit mid-point.
// Standard    : Synthesizable Verilog-2001
// ============================================================================

module uart_rx #(
    parameter integer DATA_BITS   = 8,
    parameter integer PARITY_MODE = 0,  // 0: None, 1: Even, 2: Odd
    parameter integer STOP_BITS   = 1,  // 1 or 2
    parameter integer OVERSAMPLE  = 16
) (
    input  wire                 clk,
    input  wire                 rst,
    input  wire                 rx_en,
    input  wire                 sample_tick,
    input  wire                 rx_sync,
    output reg  [DATA_BITS-1:0] rx_data,
    output reg                  rx_valid,
    output wire                 rx_busy,
    output reg                  parity_error,
    output reg                  framing_error,
    output wire [2:0]           rx_state
);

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

    // 3-sample majority windows:
    //   Start bit  : ticks (OS/2 - 2), (OS/2 - 1), (OS/2)      -> 6, 7, 8 for OS=16 (~0.44..0.56 bit)
    //   Other bits : ticks (OS - 3),   (OS - 2),   (OS - 1)    -> 13, 14, 15 for OS=16 (k.44..k.56 bit)
    localparam [OS_W-1:0] START_S0 = (OVERSAMPLE / 2) - 2;
    localparam [OS_W-1:0] START_S1 = (OVERSAMPLE / 2) - 1;
    localparam [OS_W-1:0] START_S2 = (OVERSAMPLE / 2);

    localparam [OS_W-1:0] BIT_S0 = OVERSAMPLE - 3;
    localparam [OS_W-1:0] BIT_S1 = OVERSAMPLE - 2;
    localparam [OS_W-1:0] BIT_S2 = OVERSAMPLE - 1;

    localparam [BIT_W-1:0]  BIT_MAX  = DATA_BITS - 1;
    localparam [STOP_W-1:0] STOP_MAX = STOP_BITS - 1;

    reg [2:0]           state;
    reg                 rx_sync_prev;
    reg                 wait_idle_high;
    reg [DATA_BITS-1:0] shift_reg;
    reg                 maj_s0;
    reg                 maj_s1;
    reg                 parity_err_r;
    reg                 framing_err_r;
    reg [OS_W-1:0]      os_cnt;
    reg [BIT_W-1:0]     bit_idx;
    reg [STOP_W-1:0]    stop_idx;

    // 3-point majority vote helper (rejects single-sample spikes)
    function majority3;
        input a;
        input b;
        input c;
        begin
            majority3 = (a & b) | (b & c) | (a & c);
        end
    endfunction

    function calc_expected_parity;
        input [DATA_BITS-1:0] data_in;
        begin
            if (PARITY_MODE == 1) begin
                calc_expected_parity = ^data_in;
            end else if (PARITY_MODE == 2) begin
                calc_expected_parity = ~(^data_in);
            end else begin
                calc_expected_parity = 1'b0;
            end
        end
    endfunction

    wire voted_bit = majority3(maj_s0, maj_s1, rx_sync);

    // synthesis translate_off
    initial begin
        if (DATA_BITS < 5 || DATA_BITS > 8) begin
            $display("FATAL [uart_rx]: DATA_BITS (%0d) must be between 5 and 8.", DATA_BITS);
            $finish;
        end
        if (PARITY_MODE < 0 || PARITY_MODE > 2) begin
            $display("FATAL [uart_rx]: PARITY_MODE (%0d) must be 0, 1, or 2.", PARITY_MODE);
            $finish;
        end
        if (STOP_BITS < 1 || STOP_BITS > 2) begin
            $display("FATAL [uart_rx]: STOP_BITS (%0d) must be 1 or 2.", STOP_BITS);
            $finish;
        end
        if (OVERSAMPLE < 8) begin
            $display("FATAL [uart_rx]: OVERSAMPLE (%0d) must be >= 8.", OVERSAMPLE);
            $finish;
        end
    end
    // synthesis translate_on

    assign rx_busy  = (state != ST_IDLE);
    assign rx_state = state;

    always @(posedge clk) begin
        if (rst) begin
            state          <= ST_IDLE;
            rx_sync_prev   <= 1'b1;
            wait_idle_high <= 1'b0;
            shift_reg      <= {DATA_BITS{1'b0}};
            rx_data        <= {DATA_BITS{1'b0}};
            rx_valid       <= 1'b0;
            parity_error   <= 1'b0;
            framing_error  <= 1'b0;
            parity_err_r   <= 1'b0;
            framing_err_r  <= 1'b0;
            maj_s0         <= 1'b1;
            maj_s1         <= 1'b1;
            os_cnt         <= {OS_W{1'b0}};
            bit_idx        <= {BIT_W{1'b0}};
            stop_idx       <= {STOP_W{1'b0}};
        end else begin
            // Track previous synchronized RX level for falling-edge detection
            rx_sync_prev <= rx_sync;

            // Default single-cycle pulse outputs
            rx_valid      <= 1'b0;
            parity_error  <= 1'b0;
            framing_error <= 1'b0;

            if (rx_sync == 1'b1) begin
                wait_idle_high <= 1'b0;
            end

            case (state)
                ST_IDLE: begin
                    os_cnt        <= {OS_W{1'b0}};
                    bit_idx       <= {BIT_W{1'b0}};
                    stop_idx      <= {STOP_W{1'b0}};
                    parity_err_r  <= 1'b0;
                    framing_err_r <= 1'b0;
                    maj_s0        <= 1'b1;
                    maj_s1        <= 1'b1;

                    // Detect falling edge (1 -> 0) only when enabled and not in break recovery
                    if (rx_en && !wait_idle_high && rx_sync_prev && !rx_sync) begin
                        state <= ST_START;
                    end
                end

                ST_START: begin
                    if (sample_tick) begin
                        if (os_cnt == START_S0) begin
                            maj_s0 <= rx_sync;
                            os_cnt <= os_cnt + 1'b1;
                        end else if (os_cnt == START_S1) begin
                            maj_s1 <= rx_sync;
                            os_cnt <= os_cnt + 1'b1;
                        end else if (os_cnt == START_S2) begin
                            os_cnt <= {OS_W{1'b0}};
                            if (voted_bit == 1'b0) begin
                                // Confirmed valid start bit
                                bit_idx <= {BIT_W{1'b0}};
                                state   <= ST_DATA;
                            end else begin
                                // False start / transient glitch rejected
                                state <= ST_IDLE;
                            end
                        end else begin
                            os_cnt <= os_cnt + 1'b1;
                        end
                    end
                end

                ST_DATA: begin
                    if (sample_tick) begin
                        if (os_cnt == BIT_S0) begin
                            maj_s0 <= rx_sync;
                            os_cnt <= os_cnt + 1'b1;
                        end else if (os_cnt == BIT_S1) begin
                            maj_s1 <= rx_sync;
                            os_cnt <= os_cnt + 1'b1;
                        end else if (os_cnt == BIT_S2) begin
                            os_cnt    <= {OS_W{1'b0}};
                            shift_reg <= {voted_bit, shift_reg[DATA_BITS-1:1]}; // LSB first
                            if (bit_idx == BIT_MAX) begin
                                if (PARITY_MODE != 0) begin
                                    state <= ST_PARITY;
                                end else begin
                                    stop_idx <= {STOP_W{1'b0}};
                                    state    <= ST_STOP;
                                end
                            end else begin
                                bit_idx <= bit_idx + 1'b1;
                            end
                        end else begin
                            os_cnt <= os_cnt + 1'b1;
                        end
                    end
                end

                ST_PARITY: begin
                    if (sample_tick) begin
                        if (os_cnt == BIT_S0) begin
                            maj_s0 <= rx_sync;
                            os_cnt <= os_cnt + 1'b1;
                        end else if (os_cnt == BIT_S1) begin
                            maj_s1 <= rx_sync;
                            os_cnt <= os_cnt + 1'b1;
                        end else if (os_cnt == BIT_S2) begin
                            os_cnt <= {OS_W{1'b0}};
                            if (voted_bit != calc_expected_parity(shift_reg)) begin
                                parity_err_r <= 1'b1;
                            end
                            stop_idx <= {STOP_W{1'b0}};
                            state    <= ST_STOP;
                        end else begin
                            os_cnt <= os_cnt + 1'b1;
                        end
                    end
                end

                ST_STOP: begin
                    if (sample_tick) begin
                        if (os_cnt == BIT_S0) begin
                            maj_s0 <= rx_sync;
                            os_cnt <= os_cnt + 1'b1;
                        end else if (os_cnt == BIT_S1) begin
                            maj_s1 <= rx_sync;
                            os_cnt <= os_cnt + 1'b1;
                        end else if (os_cnt == BIT_S2) begin
                            os_cnt <= {OS_W{1'b0}};
                            if (voted_bit != 1'b1) begin
                                framing_err_r <= 1'b1;
                            end

                            if (stop_idx == STOP_MAX) begin
                                // Report frame status at stop mid-point so ST_IDLE
                                // re-arms ~0.44 bit before the next start edge.
                                rx_data       <= shift_reg;
                                rx_valid      <= 1'b1;
                                parity_error  <= parity_err_r;
                                framing_error <= framing_err_r || (voted_bit != 1'b1);
                                if (!rx_sync && (voted_bit != 1'b1)) begin
                                    wait_idle_high <= 1'b1;
                                end
                                state <= ST_IDLE;
                            end else begin
                                stop_idx <= stop_idx + 1'b1;
                            end
                        end else begin
                            os_cnt <= os_cnt + 1'b1;
                        end
                    end
                end

                default: begin
                    state <= ST_IDLE;
                end
            endcase
        end
    end

endmodule
