export enum ReplyClassification {
  INTERESTED = "INTERESTED",
  NOT_INTERESTED = "NOT_INTERESTED",
  OOO_AUTOMATED = "OOO_AUTOMATED",
  OTHER = "OTHER",
}

export enum InboundMatchStatus {
  MATCHED = "matched",
  UNMATCHED = "unmatched",
}

export enum WebhookProvider {
  NYLAS = "nylas",
}

export enum WebhookEventStatus {
  RECEIVED = "received",
  PROCESSING = "processing",
  PROCESSED = "processed",
  FAILED = "failed",
}
