// Reserved worker/UI protocol types; the current web runtime implements its own contract.

export type WorkerToUI =
  | { type: "status"; phase: "initializing" | "booting" | "ready" | "destroyed" }
  | { type: "download"; file: string; loaded: number; total: number }
  | { type: "output"; data: string }
  | { type: "ready"; boot_ms: number }
  | { type: "error"; message: string };

export type UIToWorker =
  | { type: "boot" }
  | { type: "input"; data: string }
  | { type: "destroy" };
