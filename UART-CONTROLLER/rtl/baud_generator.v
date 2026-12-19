// ============================================================================
// Module      : baud_generator
// Description : Single-clock-domain fractional-rounded baud rate tick generator.
//               Emits synchronous clock-enable pulses (sample_tick at
//               OVERSAMPLE * BAUD_RATE, and baud_tick at BAUD_RATE).
//               Avoids creating derived/gated clocks for safe FPGA timing.
// Standard    : Synthesizable Verilog-2001
// ============================================================================

module baud_generator #(
    parameter integer CLK_FREQ_HZ = 50_000_000,
    parameter integer BAUD_RATE   = 115_200,
    parameter integer OVERSAMPLE  = 16
) (
    input  wire clk,
    input  wire rst,
    input  wire enable,
    output reg  sample_tick,
    output reg  baud_tick
);

    // Verilog-2001 safe ceiling log2 returning at least 1 to prevent zero-width vectors.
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

    // Rounded integer divider minimizes worst-case baud rate error vs. truncation.
    localparam integer TARGET_TICK_HZ = BAUD_RATE * OVERSAMPLE;
    localparam integer RAW_DIV        = (TARGET_TICK_HZ > 0)
                                        ? ((CLK_FREQ_HZ + (TARGET_TICK_HZ / 2)) / TARGET_TICK_HZ)
                                        : 1;
    localparam integer SAMPLE_DIV     = (RAW_DIV < 1) ? 1 : RAW_DIV;
    localparam integer CNT_W          = clog2_safe(SAMPLE_DIV);
    localparam integer OS_W           = clog2_safe(OVERSAMPLE);

    localparam [CNT_W-1:0] SAMPLE_DIV_MAX = SAMPLE_DIV - 1;
    localparam [OS_W-1:0]  OS_MAX         = OVERSAMPLE - 1;

    reg [CNT_W-1:0] div_cnt;
    reg [OS_W-1:0]  os_cnt;

    // synthesis translate_off
    initial begin
        if (CLK_FREQ_HZ <= 0) begin
            $display("FATAL [baud_generator]: CLK_FREQ_HZ (%0d) must be > 0.", CLK_FREQ_HZ);
            $finish;
        end
        if (BAUD_RATE <= 0) begin
            $display("FATAL [baud_generator]: BAUD_RATE (%0d) must be > 0.", BAUD_RATE);
            $finish;
        end
        if (OVERSAMPLE < 8) begin
            $display("FATAL [baud_generator]: OVERSAMPLE (%0d) must be >= 8 for mid-bit majority voting.", OVERSAMPLE);
            $finish;
        end
        if (CLK_FREQ_HZ < TARGET_TICK_HZ) begin
            $display("WARNING [baud_generator]: CLK_FREQ_HZ (%0d) < BAUD_RATE*OVERSAMPLE (%0d). Clamping divider to 1.",
                     CLK_FREQ_HZ, TARGET_TICK_HZ);
        end
    end
    // synthesis translate_on

    always @(posedge clk) begin
        if (rst) begin
            div_cnt     <= {CNT_W{1'b0}};
            os_cnt      <= {OS_W{1'b0}};
            sample_tick <= 1'b0;
            baud_tick   <= 1'b0;
        end else if (!enable) begin
            div_cnt     <= {CNT_W{1'b0}};
            os_cnt      <= {OS_W{1'b0}};
            sample_tick <= 1'b0;
            baud_tick   <= 1'b0;
        end else begin
            // Default pulse outputs low
            sample_tick <= 1'b0;
            baud_tick   <= 1'b0;

            if (div_cnt == SAMPLE_DIV_MAX) begin
                div_cnt     <= {CNT_W{1'b0}};
                sample_tick <= 1'b1;

                if (os_cnt == OS_MAX) begin
                    os_cnt    <= {OS_W{1'b0}};
                    baud_tick <= 1'b1;
                end else begin
                    os_cnt <= os_cnt + 1'b1;
                end
            end else begin
                div_cnt <= div_cnt + 1'b1;
            end
        end
    end

endmodule
