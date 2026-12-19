// ============================================================================
// Module      : uart_rx_sync
// Description : Parameterized multi-stage flip-flop synchronizer for the
//               asynchronous serial RX input. Resets high to match UART idle.
//               Prevents metastability propagation into the RX FSM.
// Standard    : Synthesizable Verilog-2001
// ============================================================================

module uart_rx_sync #(
    parameter integer STAGES = 2
) (
    input  wire clk,
    input  wire rst,
    input  wire rx_async,
    output wire rx_sync
);

    localparam integer SAFE_STAGES = (STAGES < 2) ? 2 : STAGES;

    // ASYNC_REG hints FPGA place-and-route tools to co-locate synchronizer FFs
    // in the same slice to minimize routing delay and maximize MTBF.
    (* ASYNC_REG = "TRUE" *) reg [SAFE_STAGES-1:0] sync_pipe;

    // synthesis translate_off
    initial begin
        if (STAGES < 2) begin
            $display("WARNING [uart_rx_sync]: STAGES (%0d) < 2; enforcing minimum 2-FF synchronizer.", STAGES);
        end
    end
    // synthesis translate_on

    always @(posedge clk) begin
        if (rst) begin
            // UART serial line idles at logic high (mark state).
            sync_pipe <= {SAFE_STAGES{1'b1}};
        end else begin
            sync_pipe <= {sync_pipe[SAFE_STAGES-2:0], rx_async};
        end
    end

    assign rx_sync = sync_pipe[SAFE_STAGES-1];

endmodule
