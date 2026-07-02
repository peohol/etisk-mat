// Frakoblet agent-kjøringslag (ADR 0030).
//
// VIKTIG (v1): denne pakken kobler IKKE til noen modellleverandør og gjør INGEN nettverkskall.
// Den definerer en modell-agnostisk port (`ModelClient`), en frakoblet stub for tester, og en
// orkestrator (`runAgent`) som validerer modell-output mot et domeneskjema og pakker resultatet i en
// `ProvenanceRun`. En ekte adapter (Anthropic/OpenAI/…) lages senere når leverandør + hemmeligheter
// er på plass.

export type { ModelClient, ModelRequest, ModelResponse } from "./modelClient";
export { createStubModelClient } from "./stubModelClient";
export type { ImageModelClient, ImageModelRequest, ImageModelResponse } from "./imageClient";
export { createStubImageModelClient, STUB_IMAGE_BASE64 } from "./stubImageClient";
export { contentHash } from "./hash";
export { runAgent } from "./runAgent";
export type { RunAgentOptions, RunAgentResult } from "./runAgent";
