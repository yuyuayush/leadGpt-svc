export enum EmailClassificationCategory {
  INTERESTED = "interested",
  NOT_INTERESTED = "not_interested",
  MEETING_REQUEST = "meeting_request",
  FOLLOW_UP = "follow_up",
  QUESTION = "question",
  ACTION_REQUIRED = "action_required",
  INFORMATION = "information",
  OUT_OF_OFFICE = "out_of_office",
  AUTOMATED_NOTIFICATION = "automated_notification",
  SPAM = "spam",
  OTHER = "other",
}

export enum EmailPriority {
  LOW = "low",
  MEDIUM = "medium",
  HIGH = "high",
  URGENT = "urgent",
}

export enum EmailSentiment {
  POSITIVE = "positive",
  NEUTRAL = "neutral",
  NEGATIVE = "negative",
  MIXED = "mixed",
}

export enum ClassificationStatus {
  PENDING = "pending",
  PROCESSING = "processing",
  COMPLETED = "completed",
  FAILED = "failed",
}

export enum ClassificationProvider {
  GROQ = "groq",
  RULES = "rules",
  MANUAL = "manual",
}
