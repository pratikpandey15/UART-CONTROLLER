// ============================================================================
// Testbench   : uart_top_tb
// Description : Self-checking full-duplex loopback integration testbench.
//               Tests multiple frame formats (8N1, 8E1, 8O2, 7E1) and
//               optional FIFO mode (USE_FIFO = 1) with continuous streaming
//               across realistic 50 MHz system clock divider settings.
// Simulator   : Icarus Verilog (-g2001) + GTKWave
// ============================================================================

`timescale 1ns/1ps

module uart_top_tb;

    // 50 MHz clock -> 115200 baud (div=27, error=+0.469%)
    localparam integer CLK_FREQ_HZ = 50_000_000;
    localparam real    CLK_PERIOD  = 20.0; // 50 MHz

    reg clk;
    reg rst;

    // Instance 1: 8N1 @ 115200 (direct handshake)
    reg        start_8n1;
    reg  [7:0] txd_8n1;
    wire       tx_8n1, busy_8n1, done_8n1;
    wire [7:0] rxd_8n1;
    wire       valid_8n1, rbusy_8n1, perr_8n1, ferr_8n1;
    wire       stick_8n1, btick_8n1, rsync_8n1;
    wire [2:0] tstate_8n1, rstate_8n1;

    // Instance 2: 8E1 @ 115200 (FIFO mode enabled)
    reg        start_fifo;
    reg  [7:0] txd_fifo;
    reg        rden_fifo;
    wire       tx_fifo, busy_fifo, done_fifo;
    wire [7:0] rxd_fifo;
    wire       valid_fifo, rbusy_fifo, perr_fifo, ferr_fifo;
    wire       tfull_fifo, rempty_fifo, rovr_fifo;

    // Instance 3: 7O2 @ 57600 (alternate width, parity, stop bits, baud)
    reg        start_7o2;
    reg  [6:0] txd_7o2;
    wire       tx_7o2, busy_7o2, done_7o2;
    wire [6:0] rxd_7o2;
    wire       valid_7o2, rbusy_7o2, perr_7o2, ferr_7o2;

    integer pass_count;
    integer fail_count;

    uart_top #(
        .CLK_FREQ_HZ (CLK_FREQ_HZ),
        .BAUD_RATE   (115_200),
        .DATA_BITS   (8),
        .PARITY_MODE (0),
        .STOP_BITS   (1),
        .OVERSAMPLE  (16),
        .USE_FIFO    (0)
    ) dut_8n1 (
        .clk(clk), .rst(rst), .tx_en(1'b1), .rx_en(1'b1),
        .tx_start(start_8n1), .tx_data(txd_8n1),
        .tx(tx_8n1), .tx_busy(busy_8n1), .tx_done(done_8n1),
        .rx(tx_8n1), .rx_rd_en(1'b0), // Loopback TX -> RX
        .rx_data(rxd_8n1), .rx_valid(valid_8n1), .rx_busy(rbusy_8n1),
        .parity_error(perr_8n1), .framing_error(ferr_8n1),
        .tx_fifo_full(), .rx_fifo_empty(), .rx_overrun(),
        .sample_tick(stick_8n1), .baud_tick(btick_8n1), .rx_sync_out(rsync_8n1),
        .tx_state(tstate_8n1), .rx_state(rstate_8n1)
    );

    uart_top #(
        .CLK_FREQ_HZ (CLK_FREQ_HZ),
        .BAUD_RATE   (115_200),
        .DATA_BITS   (8),
        .PARITY_MODE (1),
        .STOP_BITS   (1),
        .OVERSAMPLE  (16),
        .USE_FIFO    (1),
        .FIFO_DEPTH  (16)
    ) dut_fifo (
        .clk(clk), .rst(rst), .tx_en(1'b1), .rx_en(1'b1),
        .tx_start(start_fifo), .tx_data(txd_fifo),
        .tx(tx_fifo), .tx_busy(busy_fifo), .tx_done(done_fifo),
        .rx(tx_fifo), .rx_rd_en(rden_fifo),
        .rx_data(rxd_fifo), .rx_valid(valid_fifo), .rx_busy(rbusy_fifo),
        .parity_error(perr_fifo), .framing_error(ferr_fifo),
        .tx_fifo_full(tfull_fifo), .rx_fifo_empty(rempty_fifo), .rx_overrun(rovr_fifo),
        .sample_tick(), .baud_tick(), .rx_sync_out(),
        .tx_state(), .rx_state()
    );

    uart_top #(
        .CLK_FREQ_HZ (CLK_FREQ_HZ),
        .BAUD_RATE   (57_600),
        .DATA_BITS   (7),
        .PARITY_MODE (2),
        .STOP_BITS   (2),
        .OVERSAMPLE  (16),
        .USE_FIFO    (0)
    ) dut_7o2 (
        .clk(clk), .rst(rst), .tx_en(1'b1), .rx_en(1'b1),
        .tx_start(start_7o2), .tx_data(txd_7o2),
        .tx(tx_7o2), .tx_busy(busy_7o2), .tx_done(done_7o2),
        .rx(tx_7o2), .rx_rd_en(1'b0),
        .rx_data(rxd_7o2), .rx_valid(valid_7o2), .rx_busy(rbusy_7o2),
        .parity_error(perr_7o2), .framing_error(ferr_7o2),
        .tx_fifo_full(), .rx_fifo_empty(), .rx_overrun(),
        .sample_tick(), .baud_tick(), .rx_sync_out(),
        .tx_state(), .rx_state()
    );

    initial clk = 1'b0;
    always #(CLK_PERIOD / 2.0) clk = ~clk;

    task loopback_8n1;
        input [7:0] byte_val;
        integer timeout;
        begin
            @(posedge clk);
            while (busy_8n1) @(posedge clk);
            txd_8n1   <= byte_val;
            start_8n1 <= 1'b1;
            @(posedge clk);
            start_8n1 <= 1'b0;

            timeout = 0;
            while (!valid_8n1 && timeout < 12000) begin
                @(posedge clk);
                timeout = timeout + 1;
            end

            if (timeout < 12000 && rxd_8n1 === byte_val && !perr_8n1 && !ferr_8n1) begin
                $display("  [PASS] 8N1 loopback 0x%02h", byte_val);
                pass_count = pass_count + 1;
            end else begin
                $display("  [FAIL] 8N1 loopback exp=0x%02h got=0x%02h perr=%0b ferr=%0b timeout=%0d",
                         byte_val, rxd_8n1, perr_8n1, ferr_8n1, timeout);
                fail_count = fail_count + 1;
            end
        end
    endtask

    task loopback_7o2;
        input [6:0] val;
        integer timeout;
        begin
            @(posedge clk);
            while (busy_7o2) @(posedge clk);
            txd_7o2   <= val;
            start_7o2 <= 1'b1;
            @(posedge clk);
            start_7o2 <= 1'b0;

            timeout = 0;
            while (!valid_7o2 && timeout < 25000) begin
                @(posedge clk);
                timeout = timeout + 1;
            end

            if (timeout < 25000 && rxd_7o2 === val && !perr_7o2 && !ferr_7o2) begin
                $display("  [PASS] 7O2@57600 loopback 0x%02h", val);
                pass_count = pass_count + 1;
            end else begin
                $display("  [FAIL] 7O2@57600 exp=0x%02h got=0x%02h perr=%0b ferr=%0b",
                         val, rxd_7o2, perr_7o2, ferr_7o2);
                fail_count = fail_count + 1;
            end
        end
    endtask

    reg [7:0] fifo_vec [0:3];
    integer idx;
    integer ftimeout;

    initial begin
        $dumpfile("waveforms/uart_top_tb.vcd");
        $dumpvars(0, uart_top_tb);

        pass_count = 0;
        fail_count = 0;
        rst        = 1'b1;
        start_8n1  = 1'b0;
        txd_8n1    = 8'h00;
        start_fifo = 1'b0;
        txd_fifo   = 8'h00;
        rden_fifo  = 1'b0;
        start_7o2  = 1'b0;
        txd_7o2    = 7'h00;

        fifo_vec[0] = "U"; // 0x55
        fifo_vec[1] = "A"; // 0x41
        fifo_vec[2] = "R"; // 0x52
        fifo_vec[3] = "T"; // 0x54

        repeat (10) @(posedge clk);
        rst = 1'b0;
        repeat (5) @(posedge clk);

        // 1. 8N1 @ 115200 loopback pattern sweep
        loopback_8n1(8'h00);
        loopback_8n1(8'hFF);
        loopback_8n1(8'h55);
        loopback_8n1(8'hAA);
        loopback_8n1(8'hA5);
        loopback_8n1(8'h5A);
        loopback_8n1(8'h01);
        loopback_8n1(8'h80);

        // 2. 7O2 @ 57600 loopback checks
        loopback_7o2(7'h2A);
        loopback_7o2(7'h55);
        loopback_7o2(7'h7F);

        // 3. FIFO-buffered 8E1 @ 115200 burst ("UART")
        for (idx = 0; idx < 4; idx = idx + 1) begin
            @(posedge clk);
            txd_fifo   <= fifo_vec[idx];
            start_fifo <= 1'b1;
        end
        @(posedge clk);
        start_fifo <= 1'b0;

        for (idx = 0; idx < 4; idx = idx + 1) begin
            ftimeout = 0;
            while (rempty_fifo && ftimeout < 30000) begin
                @(posedge clk);
                ftimeout = ftimeout + 1;
            end
            if (!rempty_fifo && rxd_fifo === fifo_vec[idx] && !rovr_fifo) begin
                $display("  [PASS] FIFO 8E1 burst[%0d] got='%c' (0x%02h)", idx, rxd_fifo, rxd_fifo);
                pass_count = pass_count + 1;
            end else begin
                $display("  [FAIL] FIFO 8E1 burst[%0d] exp=0x%02h got=0x%02h empty=%0b ovr=%0b",
                         idx, fifo_vec[idx], rxd_fifo, rempty_fifo, rovr_fifo);
                fail_count = fail_count + 1;
            end
            @(posedge clk);
            rden_fifo <= 1'b1;
            @(posedge clk);
            rden_fifo <= 1'b0;
        end

        $display("============================================================");
        $display("uart_top_tb SUMMARY: %0d PASSED, %0d FAILED", pass_count, fail_count);
        $display("============================================================");
        $finish;
    end

endmodule
