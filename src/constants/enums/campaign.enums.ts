export enum CampaignStatus {
  DRAFT = "draft",
  ACTIVE = "active",
  PAUSED = "paused",
  COMPLETED = "completed",
  CANCELLED = "cancelled",
}

export enum CampaignProspectStatus {
  ENROLLED = "enrolled",
  ACTIVE = "active",
  REPLIED = "replied",
  COMPLETED = "completed",
  FAILED = "failed",
  CANCELLED = "cancelled",
  UNSUBSCRIBED = "unsubscribed",
}

export enum StopReason {
  REPLY = "reply",
  PROSPECT_REPLY = "prospect_reply",
  UNSUBSCRIBE = "unsubscribe",
  MANUAL_CANCELLATION = "manual_cancellation",
  BOUNCE = "bounce",
  ERROR = "error",
}
