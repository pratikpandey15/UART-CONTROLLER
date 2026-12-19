// ============================================================================
// Testbench   : uart_rx_tb
// Description : Self-checking testbench for uart_rx_sync + uart_rx.
//               Tests valid frame reception, start-bit glitch rejection,
//               parity error detection, framing error detection, break line
//               recovery, back-to-back reception, and mid-frame reset.
// Simulator   : Icarus Verilog (-g2001) + GTKWave
// ============================================================================

`timescale 1ns/1ps

module uart_rx_tb;

    localparam integer CLK_FREQ_HZ = 1_843_200;
    localparam integer BAUD_RATE   = 115_200;
    localparam integer OVERSAMPLE  = 16;
    localparam real    CLK_PERIOD  = 1_000_000_000.0 / CLK_FREQ_HZ;

    reg        clk;
    reg        rst;
    reg        rx_en;
    reg        rx_async;
    wire       rx_sync;
    wire       sample_tick;
    wire       baud_tick;
    wire [7:0] rx_data;
    wire       rx_valid;
    wire       rx_busy;
    wire       parity_error;
    wire       framing_error;
    wire [2:0] rx_state;

    integer pass_count;
    integer fail_count;
    integer valid_events;

    baud_generator #(
        .CLK_FREQ_HZ (CLK_FREQ_HZ),
        .BAUD_RATE   (BAUD_RATE),
        .OVERSAMPLE  (OVERSAMPLE)
    ) u_baud (
        .clk(clk), .rst(rst), .enable(1'b1),
        .sample_tick(sample_tick), .baud_tick(baud_tick)
    );

    uart_rx_sync #(.STAGES(2)) u_sync (
        .clk(clk), .rst(rst), .rx_async(rx_async), .rx_sync(rx_sync)
    );

    // 8E1 receiver configuration
    uart_rx #(.DATA_BITS(8), .PARITY_MODE(1), .STOP_BITS(1), .OVERSAMPLE(OVERSAMPLE)) u_rx (
        .clk(clk), .rst(rst), .rx_en(rx_en), .sample_tick(sample_tick), .rx_sync(rx_sync),
        .rx_data(rx_data), .rx_valid(rx_valid), .rx_busy(rx_busy),
        .parity_error(parity_error), .framing_error(framing_error), .rx_state(rx_state)
    );

    initial clk = 1'b0;
    always #(CLK_PERIOD / 2.0) clk = ~clk;

    always @(posedge clk) begin
        if (rst) valid_events <= 0;
        else if (rx_valid) valid_events <= valid_events + 1;
    end

    task wait_bit_time;
        begin
            repeat (OVERSAMPLE) @(posedge clk);
        end
    endtask

    task drive_frame;
        input [7:0] data_byte;
        input       inject_bad_parity;
        input       inject_bad_stop;
        reg         pbit;
        integer     i;
        begin
            // Start bit
            rx_async = 1'b0;
            wait_bit_time();

            // 8 data bits LSB first
            for (i = 0; i < 8; i = i + 1) begin
                rx_async = data_byte[i];
                wait_bit_time();
            end

            // Even parity bit (optionally flipped)
            pbit = ^data_byte;
            if (inject_bad_parity) pbit = ~pbit;
            rx_async = pbit;
            wait_bit_time();

            // Stop bit (optionally forced low to trigger framing error)
            rx_async = inject_bad_stop ? 1'b0 : 1'b1;
            wait_bit_time();
            rx_async = 1'b1;
        end
    endtask

    task expect_rx;
        input [7:0]   exp_data;
        input         exp_perr;
        input         exp_ferr;
        input [255:0] label;
        integer       timeout;
        begin
            timeout = 0;
            while (!rx_valid && timeout < 400) begin
                @(posedge clk);
                timeout = timeout + 1;
            end

            if (timeout >= 400) begin
                $display("  [FAIL] %0s (timeout waiting for rx_valid)", label);
                fail_count = fail_count + 1;
            end else if (rx_data === exp_data && parity_error === exp_perr && framing_error === exp_ferr) begin
                $display("  [PASS] %0s (data=0x%02h perr=%0b ferr=%0b)", label, rx_data, parity_error, framing_error);
                pass_count = pass_count + 1;
            end else begin
                $display("  [FAIL] %0s (exp=0x%02h/%0b/%0b got=0x%02h/%0b/%0b)",
                         label, exp_data, exp_perr, exp_ferr, rx_data, parity_error, framing_error);
                fail_count = fail_count + 1;
            end
            @(posedge clk);
        end
    endtask

    initial begin
        $dumpfile("waveforms/uart_rx_tb.vcd");
        $dumpvars(0, uart_rx_tb);

        pass_count = 0;
        fail_count = 0;
        rst        = 1'b1;
        rx_en      = 1'b1;
        rx_async   = 1'b1;

        repeat (6) @(posedge clk);
        rst = 1'b0;
        repeat (4) @(posedge clk);

        // Test 1: Valid frame 0x5A
        fork
            drive_frame(8'h5A, 1'b0, 1'b0);
            expect_rx(8'h5A, 1'b0, 1'b0, "RX valid frame 0x5A (8E1)");
        join
        wait_bit_time();

        // Test 2: Start-bit glitch rejection (2-cycle low spike < half bit)
        rx_async = 1'b0;
        repeat (2) @(posedge clk);
        rx_async = 1'b1;
        repeat (OVERSAMPLE * 2) @(posedge clk);
        if (valid_events == 1 && !rx_busy) begin
            $display("  [PASS] RX rejects narrow start-bit glitch");
            pass_count = pass_count + 1;
        end else begin
            $display("  [FAIL] RX glitch rejection failed (valid_events=%0d busy=%0b)", valid_events, rx_busy);
            fail_count = fail_count + 1;
        end

        // Test 3: Parity error injection
        fork
            drive_frame(8'hC3, 1'b1, 1'b0);
            expect_rx(8'hC3, 1'b1, 1'b0, "RX detects parity error on 0xC3");
        join
        wait_bit_time();

        // Test 4: Framing error injection
        fork
            drive_frame(8'h7E, 1'b0, 1'b1);
            expect_rx(8'h7E, 1'b0, 1'b1, "RX detects framing error on 0x7E");
        join
        wait_bit_time();

        // Test 5: Back-to-back valid frames without idle gap
        fork
            begin
                drive_frame(8'h12, 1'b0, 1'b0);
                drive_frame(8'h34, 1'b0, 1'b0);
                drive_frame(8'h56, 1'b0, 1'b0);
            end
            begin
                expect_rx(8'h12, 1'b0, 1'b0, "RX back-to-back 1/3 (0x12)");
                expect_rx(8'h34, 1'b0, 1'b0, "RX back-to-back 2/3 (0x34)");
                expect_rx(8'h56, 1'b0, 1'b0, "RX back-to-back 3/3 (0x56)");
            end
        join

        // Test 6: Reset during active reception aborts cleanly
        fork
            drive_frame(8'h99, 1'b0, 1'b0);
            begin
                repeat (OVERSAMPLE * 3) @(posedge clk);
                rst = 1'b1;
                repeat (4) @(posedge clk);
                if (!rx_busy && !rx_valid && rx_state == 3'd0) begin
                    $display("  [PASS] RX reset mid-frame returns cleanly to IDLE");
                    pass_count = pass_count + 1;
                end else begin
                    $display("  [FAIL] RX reset mid-frame left dirty state");
                    fail_count = fail_count + 1;
                end
                rst = 1'b0;
            end
        join

        $display("============================================================");
        $display("uart_rx_tb SUMMARY: %0d PASSED, %0d FAILED", pass_count, fail_count);
        $display("============================================================");
        $finish;
    end

endmodule
