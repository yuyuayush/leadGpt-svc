export enum SendJobStatus {
  SCHEDULED = "scheduled",
  QUEUED = "queued",
  PROCESSING = "processing",
  RETRYING = "retrying",
  SENT = "sent",
  FAILED = "failed",
  CANCELLED = "cancelled",
  SIMULATED = "simulated",
  UNKNOWN = "unknown",
  DEAD_LETTER = "dead_letter",
}

export enum DispatchStatus {
  PENDING = "pending",
  DISPATCHED = "dispatched",
}

export enum EmailProvider {
  NYLAS = "nylas",
}

export enum DeliveryMode {
  REAL = "real",
  DRY_RUN = "dry_run",
}
