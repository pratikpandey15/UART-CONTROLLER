// ============================================================================
// Testbench   : uart_fifo_tb
// Description : Self-checking testbench for uart_fifo covering reset, push,
//               pop, wrap-around, full/empty flags, simultaneous R/W, and
//               overflow/underflow flag reporting.
// Simulator   : Icarus Verilog (-g2001)
// ============================================================================

`timescale 1ns/1ps

module uart_fifo_tb;

    localparam integer DATA_W = 8;
    localparam integer ADDR_W = 2; // DEPTH = 4
    localparam integer DEPTH  = (1 << ADDR_W);

    reg               clk;
    reg               rst;
    reg               wr_en;
    reg  [DATA_W-1:0] wr_data;
    reg               rd_en;
    wire [DATA_W-1:0] rd_data;
    wire              full;
    wire              empty;
    wire [ADDR_W:0]   count;
    wire              overflow;
    wire              underflow;

    integer pass_count;
    integer fail_count;
    integer i;

    uart_fifo #(.DATA_WIDTH(DATA_W), .ADDR_W(ADDR_W)) dut (
        .clk(clk), .rst(rst), .wr_en(wr_en), .wr_data(wr_data),
        .rd_en(rd_en), .rd_data(rd_data), .full(full), .empty(empty),
        .count(count), .overflow(overflow), .underflow(underflow)
    );

    initial clk = 1'b0;
    always #5 clk = ~clk;

    task check;
        input cond;
        input [255:0] msg;
        begin
            if (cond) begin
                $display("  [PASS] %0s", msg);
                pass_count = pass_count + 1;
            end else begin
                $display("  [FAIL] %0s", msg);
                fail_count = fail_count + 1;
            end
        end
    endtask

    initial begin
        $dumpfile("waveforms/uart_fifo_tb.vcd");
        $dumpvars(0, uart_fifo_tb);

        pass_count = 0;
        fail_count = 0;
        rst        = 1'b1;
        wr_en      = 1'b0;
        rd_en      = 1'b0;
        wr_data    = 8'h00;

        repeat (3) @(posedge clk);
        check(empty && !full && count == 0, "Reset initializes empty=1, full=0, count=0");
        rst = 1'b0;

        // Underflow check
        @(posedge clk);
        rd_en <= 1'b1;
        @(posedge clk);
        rd_en <= 1'b0;
        @(posedge clk);
        check(underflow === 1'b1 && empty, "Reading empty FIFO asserts underflow");

        // Fill to DEPTH
        for (i = 0; i < DEPTH; i = i + 1) begin
            @(posedge clk);
            wr_en   <= 1'b1;
            wr_data <= 8'hA0 + i[7:0];
        end
        @(posedge clk);
        wr_en <= 1'b0;
        @(posedge clk);
        check(full && !empty && count == DEPTH, "FIFO reports full=1 when count==DEPTH");

        // Overflow check
        @(posedge clk);
        wr_en   <= 1'b1;
        wr_data <= 8'hEE;
        @(posedge clk);
        wr_en <= 1'b0;
        @(posedge clk);
        check(overflow === 1'b1 && full, "Writing full FIFO asserts overflow");

        // Simultaneous R/W while full (must pop 0xA0, push 0x55, no overflow)
        @(posedge clk);
        wr_en   <= 1'b1;
        wr_data <= 8'h55;
        rd_en   <= 1'b1;
        check(rd_data === 8'hA0, "FWFT head matches 0xA0 before simultaneous R/W");
        @(posedge clk);
        wr_en <= 1'b0;
        rd_en <= 1'b0;
        @(posedge clk);
        check(full && !overflow && rd_data === 8'hA1, "Simultaneous R/W wraps without overflow");

        // Drain remaining 4 entries (0xA1, 0xA2, 0xA3, 0x55)
        for (i = 0; i < 4; i = i + 1) begin
            if (i < 3) check(rd_data === (8'hA1 + i[7:0]), "FIFO order preserved on drain");
            else       check(rd_data === 8'h55, "Wrapped entry 0x55 read last");
            @(posedge clk);
            rd_en <= 1'b1;
            @(posedge clk);
            rd_en <= 1'b0;
        end
        @(posedge clk);
        check(empty && !full && count == 0, "FIFO returns empty after full drain");

        $display("============================================================");
        $display("uart_fifo_tb SUMMARY: %0d PASSED, %0d FAILED", pass_count, fail_count);
        $display("============================================================");
        $finish;
    end

endmodule
