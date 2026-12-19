// ============================================================================
// Module      : uart_fifo
// Description : Optional synchronous power-of-two FIFO for TX/RX buffering.
//               Parameterized by ADDR_W so DEPTH = 2^ADDR_W is guaranteed valid
//               at elaboration time in strict Verilog-2001.
//               Uses an extra pointer MSB to disambiguate full vs. empty.
// Standard    : Synthesizable Verilog-2001
// ============================================================================

module uart_fifo #(
    parameter integer DATA_WIDTH = 8,
    parameter integer ADDR_W     = 4   // DEPTH = 2^ADDR_W (default 16 entries)
) (
    input  wire                  clk,
    input  wire                  rst,
    input  wire                  wr_en,
    input  wire [DATA_WIDTH-1:0] wr_data,
    input  wire                  rd_en,
    output wire [DATA_WIDTH-1:0] rd_data,
    output wire                  full,
    output wire                  empty,
    output wire [ADDR_W:0]       count,
    output reg                   overflow,
    output reg                   underflow
);

    localparam integer DEPTH = (1 << ADDR_W);

    reg [DATA_WIDTH-1:0] mem [0:DEPTH-1];
    reg [ADDR_W:0]       wr_ptr;
    reg [ADDR_W:0]       rd_ptr;

    wire do_write = wr_en && !full;
    wire do_read  = rd_en && !empty;

    // synthesis translate_off
    initial begin
        if (ADDR_W < 1) begin
            $display("FATAL [uart_fifo]: ADDR_W (%0d) must be >= 1 (DEPTH >= 2).", ADDR_W);
            $finish;
        end
    end
    // synthesis translate_on

    assign empty   = (wr_ptr == rd_ptr);
    assign full    = (wr_ptr[ADDR_W] != rd_ptr[ADDR_W]) &&
                     (wr_ptr[ADDR_W-1:0] == rd_ptr[ADDR_W-1:0]);
    assign count   = wr_ptr - rd_ptr;
    // First-word fall-through (FWFT) read port for minimal control latency
    assign rd_data = mem[rd_ptr[ADDR_W-1:0]];

    always @(posedge clk) begin
        if (rst) begin
            wr_ptr    <= {(ADDR_W+1){1'b0}};
            rd_ptr    <= {(ADDR_W+1){1'b0}};
            overflow  <= 1'b0;
            underflow <= 1'b0;
        end else begin
            // Simultaneous read+write into a full FIFO does not overflow.
            overflow  <= wr_en && full && !do_read;
            underflow <= rd_en && empty;

            if (do_write) begin
                mem[wr_ptr[ADDR_W-1:0]] <= wr_data;
                wr_ptr <= wr_ptr + 1'b1;
            end

            if (do_read) begin
                rd_ptr <= rd_ptr + 1'b1;
            end
        end
    end

endmodule
