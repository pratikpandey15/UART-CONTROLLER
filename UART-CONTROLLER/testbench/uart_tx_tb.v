// ============================================================================
// Testbench   : uart_tx_tb
// Description : Self-checking testbench for uart_tx. Independently decodes
//               the serial TX line bit-by-bit and verifies reset, idle level,
//               start bit, LSB-first data, parity (NONE/EVEN/ODD), 1 & 2 stop
//               bits, busy/done pulses, and consecutive back-to-back frames.
// Simulator   : Icarus Verilog (-g2001) + GTKWave
// ============================================================================

`timescale 1ns/1ps

module uart_tx_tb;

    localparam integer CLK_FREQ_HZ = 1_843_200; // Clean 16x115200 integer sim clock
    localparam integer BAUD_RATE   = 115_200;
    localparam integer OVERSAMPLE  = 16;
    localparam real    CLK_PERIOD  = 1_000_000_000.0 / CLK_FREQ_HZ;

    reg        clk;
    reg        rst;
    reg        tx_en;
    wire       sample_tick;
    wire       baud_tick;

    // Primary DUT: 8E1 (even parity, 1 stop bit)
    reg        tx_start_e1;
    reg  [7:0] tx_data_e1;
    wire       tx_e1;
    wire       tx_busy_e1;
    wire       tx_done_e1;
    wire [2:0] tx_state_e1;

    // Secondary DUT: 8O2 (odd parity, 2 stop bits)
    reg        tx_start_o2;
    reg  [7:0] tx_data_o2;
    wire       tx_o2;
    wire       tx_busy_o2;
    wire       tx_done_o2;
    wire [2:0] tx_state_o2;

    // Tertiary DUT: 8N1 (no parity, 1 stop bit)
    reg        tx_start_n1;
    reg  [7:0] tx_data_n1;
    wire       tx_n1;
    wire       tx_busy_n1;
    wire       tx_done_n1;
    wire [2:0] tx_state_n1;

    integer pass_count;
    integer fail_count;
    integer done_pulses_n1;

    baud_generator #(
        .CLK_FREQ_HZ (CLK_FREQ_HZ),
        .BAUD_RATE   (BAUD_RATE),
        .OVERSAMPLE  (OVERSAMPLE)
    ) u_baud (
        .clk         (clk),
        .rst         (rst),
        .enable      (1'b1),
        .sample_tick (sample_tick),
        .baud_tick   (baud_tick)
    );

    uart_tx #(.DATA_BITS(8), .PARITY_MODE(1), .STOP_BITS(1), .OVERSAMPLE(OVERSAMPLE)) u_tx_8e1 (
        .clk(clk), .rst(rst), .tx_en(tx_en), .sample_tick(sample_tick),
        .tx_start(tx_start_e1), .tx_data(tx_data_e1),
        .tx(tx_e1), .tx_busy(tx_busy_e1), .tx_done(tx_done_e1), .tx_state(tx_state_e1)
    );

    uart_tx #(.DATA_BITS(8), .PARITY_MODE(2), .STOP_BITS(2), .OVERSAMPLE(OVERSAMPLE)) u_tx_8o2 (
        .clk(clk), .rst(rst), .tx_en(tx_en), .sample_tick(sample_tick),
        .tx_start(tx_start_o2), .tx_data(tx_data_o2),
        .tx(tx_o2), .tx_busy(tx_busy_o2), .tx_done(tx_done_o2), .tx_state(tx_state_o2)
    );

    uart_tx #(.DATA_BITS(8), .PARITY_MODE(0), .STOP_BITS(1), .OVERSAMPLE(OVERSAMPLE)) u_tx_8n1 (
        .clk(clk), .rst(rst), .tx_en(tx_en), .sample_tick(sample_tick),
        .tx_start(tx_start_n1), .tx_data(tx_data_n1),
        .tx(tx_n1), .tx_busy(tx_busy_n1), .tx_done(tx_done_n1), .tx_state(tx_state_n1)
    );

    initial clk = 1'b0;
    always #(CLK_PERIOD / 2.0) clk = ~clk;

    always @(posedge clk) begin
        if (rst) done_pulses_n1 <= 0;
        else if (tx_done_n1) done_pulses_n1 <= done_pulses_n1 + 1;
    end

    task check_cond;
        input cond;
        input [255:0] label;
        begin
            if (cond) begin
                $display("  [PASS] %0s", label);
                pass_count = pass_count + 1;
            end else begin
                $display("  [FAIL] %0s", label);
                fail_count = fail_count + 1;
            end
        end
    endtask

    // Wait N sample_tick pulses
    task wait_sample_ticks;
        input integer n;
        integer k;
        begin
            for (k = 0; k < n; k = k + 1) begin
                @(posedge clk);
                while (!sample_tick) @(posedge clk);
            end
        end
    endtask

    // Capture and verify a single serial frame from the TX pin
    task verify_tx_frame;
        input [7:0]   exp_data;
        input integer parity_mode;
        input integer stop_bits;
        input integer dut_sel; // 0: 8N1, 1: 8E1, 2: 8O2
        input [255:0] label;
        reg [7:0]     captured;
        reg           rx_pin;
        reg           exp_par;
        reg           par_ok;
        reg           stop_ok;
        integer       i;
        begin
            // Wait for falling edge (start bit)
            rx_pin = (dut_sel == 0) ? tx_n1 : (dut_sel == 1) ? tx_e1 : tx_o2;
            while (rx_pin !== 1'b0) begin
                @(posedge clk);
                rx_pin = (dut_sel == 0) ? tx_n1 : (dut_sel == 1) ? tx_e1 : tx_o2;
            end

            // Move to center of start bit and verify it stays low
            wait_sample_ticks(OVERSAMPLE / 2);
            rx_pin = (dut_sel == 0) ? tx_n1 : (dut_sel == 1) ? tx_e1 : tx_o2;
            if (rx_pin !== 1'b0) begin
                $display("  [FAIL] %0s (start bit not low at mid-bit)", label);
                fail_count = fail_count + 1;
            end

            // Sample 8 data bits LSB-first
            captured = 8'h00;
            for (i = 0; i < 8; i = i + 1) begin
                wait_sample_ticks(OVERSAMPLE);
                rx_pin = (dut_sel == 0) ? tx_n1 : (dut_sel == 1) ? tx_e1 : tx_o2;
                captured[i] = rx_pin;
            end

            // Sample optional parity bit
            par_ok = 1'b1;
            if (parity_mode != 0) begin
                wait_sample_ticks(OVERSAMPLE);
                rx_pin = (dut_sel == 0) ? tx_n1 : (dut_sel == 1) ? tx_e1 : tx_o2;
                exp_par = (parity_mode == 1) ? (^exp_data) : ~(^exp_data);
                if (rx_pin !== exp_par) par_ok = 1'b0;
            end

            // Sample stop bits
            stop_ok = 1'b1;
            for (i = 0; i < stop_bits; i = i + 1) begin
                wait_sample_ticks(OVERSAMPLE);
                rx_pin = (dut_sel == 0) ? tx_n1 : (dut_sel == 1) ? tx_e1 : tx_o2;
                if (rx_pin !== 1'b1) stop_ok = 1'b0;
            end

            if (captured === exp_data && par_ok && stop_ok) begin
                $display("  [PASS] %0s (got=0x%02h)", label, captured);
                pass_count = pass_count + 1;
            end else begin
                $display("  [FAIL] %0s (exp=0x%02h got=0x%02h par_ok=%0b stop_ok=%0b)",
                         label, exp_data, captured, par_ok, stop_ok);
                fail_count = fail_count + 1;
            end
        end
    endtask

    initial begin
        $dumpfile("waveforms/uart_tx_tb.vcd");
        $dumpvars(0, uart_tx_tb);

        pass_count  = 0;
        fail_count  = 0;
        rst         = 1'b1;
        tx_en       = 1'b1;
        tx_start_n1 = 1'b0;
        tx_data_n1  = 8'h00;
        tx_start_e1 = 1'b0;
        tx_data_e1  = 8'h00;
        tx_start_o2 = 1'b0;
        tx_data_o2  = 8'h00;

        repeat (6) @(posedge clk);
        check_cond(tx_n1 === 1'b1 && tx_e1 === 1'b1 && tx_o2 === 1'b1, "Reset holds all TX lines idle high");
        check_cond(tx_busy_n1 === 1'b0 && tx_done_n1 === 1'b0, "Reset clears busy and done");

        rst = 1'b0;
        repeat (4) @(posedge clk);

        // Test 1: 8N1 single byte + LSB-first check (0xA5 = 1010_0101)
        fork
            begin
                @(posedge clk);
                tx_data_n1  <= 8'hA5;
                tx_start_n1 <= 1'b1;
                @(posedge clk);
                tx_start_n1 <= 1'b0;
                tx_data_n1  <= 8'hFF; // Mutate input to prove latching works
            end
            verify_tx_frame(8'hA5, 0, 1, 0, "TX 8N1 0xA5 LSB-first + input latch");
        join
        wait_sample_ticks(OVERSAMPLE);

        // Test 2: 8E1 even parity check (0x53 has 4 ones -> parity=0, 0x57 has 5 ones -> parity=1)
        fork
            begin
                @(posedge clk);
                tx_data_e1  <= 8'h53;
                tx_start_e1 <= 1'b1;
                @(posedge clk);
                tx_start_e1 <= 1'b0;
            end
            verify_tx_frame(8'h53, 1, 1, 1, "TX 8E1 0x53 even parity bit=0");
        join
        wait_sample_ticks(OVERSAMPLE);

        fork
            begin
                @(posedge clk);
                tx_data_e1  <= 8'h57;
                tx_start_e1 <= 1'b1;
                @(posedge clk);
                tx_start_e1 <= 1'b0;
            end
            verify_tx_frame(8'h57, 1, 1, 1, "TX 8E1 0x57 even parity bit=1");
        join
        wait_sample_ticks(OVERSAMPLE);

        // Test 3: 8O2 odd parity + 2 stop bits (0x3C has 4 ones -> odd parity=1)
        fork
            begin
                @(posedge clk);
                tx_data_o2  <= 8'h3C;
                tx_start_o2 <= 1'b1;
                @(posedge clk);
                tx_start_o2 <= 1'b0;
            end
            verify_tx_frame(8'h3C, 2, 2, 2, "TX 8O2 0x3C odd parity + 2 stop bits");
        join
        wait_sample_ticks(OVERSAMPLE);

        // Test 4: Consecutive back-to-back transmissions on 8N1 (0x00, 0xFF, 0x55)
        // Queue next byte while the active frame is still shifting so zero-bubble
        // ST_STOP -> ST_START transition latches the new byte immediately.
        fork
            begin
                @(posedge clk);
                tx_data_n1  <= 8'h00;
                tx_start_n1 <= 1'b1;
                wait (tx_state_n1 == 3'd2); // 0x00 latched and shifting in ST_DATA
                @(posedge clk);
                tx_data_n1  <= 8'hFF;
                wait (tx_done_n1 === 1'b1); // 0x00 done; 0xFF latched into ST_START
                @(posedge clk);
                tx_data_n1  <= 8'h55;
                wait (tx_done_n1 === 1'b1); // 0xFF done; 0x55 latched into ST_START
                @(posedge clk);
                tx_start_n1 <= 1'b0;
                wait (tx_done_n1 === 1'b1); // 0x55 done
            end
            begin
                verify_tx_frame(8'h00, 0, 1, 0, "TX back-to-back frame 1 (0x00)");
                verify_tx_frame(8'hFF, 0, 1, 0, "TX back-to-back frame 2 (0xFF)");
                verify_tx_frame(8'h55, 0, 1, 0, "TX back-to-back frame 3 (0x55)");
            end
        join
        repeat (8) @(posedge clk);
        check_cond(tx_busy_n1 === 1'b0, "TX returns to not-busy after burst");
        check_cond(done_pulses_n1 == 4, "TX emitted exact tx_done pulse count (4)");

        $display("============================================================");
        $display("uart_tx_tb SUMMARY: %0d PASSED, %0d FAILED", pass_count, fail_count);
        $display("============================================================");
        $finish;
    end

endmodule
