export const treasuryAbi = [
  {
    type: "function",
    name: "treasuryVersion",
    stateMutability: "pure",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "requestHash",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [{ type: "bytes32" }],
  },
  {
    type: "function",
    name: "createRequestProposal",
    stateMutability: "nonpayable",
    inputs: [
      { name: "recipient", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "description", type: "string" },
      { name: "digest", type: "bytes32" },
    ],
    outputs: [{ type: "uint256" }],
  },
  { type: "error", name: "NoWithdrawalRights", inputs: [] },
] as const;
