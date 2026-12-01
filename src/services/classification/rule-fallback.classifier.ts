import {
  EmailClassificationCategory,
  EmailPriority,
  EmailSentiment,
} from "../../constants/enums/classification.enums";
import {
  EmailClassificationInput,
  EmailClassificationResult,
} from "../../types/classification.types";

const OOO_PATTERNS = [
  /\bout of office\b/i,
  /\booo\b/i,
  /\bautomatic reply\b/i,
  /\bauto[-\s]?reply\b/i,
  /\baway from (my )?(desk|email|office)\b/i,
  /\bon (vacation|leave|pto|holiday)\b/i,
  /\bcurrently unavailable\b/i,
  /\bwill respond when i return\b/i,
  /\blimited access to (my )?email\b/i,
];

const AUTOMATED_PATTERNS = [
  /\bdo not reply\b/i,
  /\bnoreply\b/i,
  /\bdelivery status notification\b/i,
  /\bmailer-daemon\b/i,
  /\breceipt for your\b/i,
  /\bpassword reset\b/i,
  /\bverification code\b/i,
  /\bautomated notification\b/i,
];

const SPAM_PATTERNS = [
  /\bclaim your prize\b/i,
  /\bwire transfer\b/i,
  /\bcrypto giveaway\b/i,
  /\bact now.*limited time\b/i,
];

const NOT_INTERESTED_PATTERNS = [
  /\bnot interested\b/i,
  /\bno thanks\b/i,
  /\bno thank you\b/i,
  /\bunsubscribe\b/i,
  /\bremove me\b/i,
  /\btake me off\b/i,
  /\bstop emailing\b/i,
  /\bdo not contact\b/i,
  /\bnot a (good )?fit\b/i,
  /\bpass (for|on) now\b/i,
];

const MEETING_PATTERNS = [
  /\bschedule a call\b/i,
  /\b(quick|brief) call\b/i,
  /\bcan we (do|have|set up|schedule)\s+a\s+(quick\s+)?(call|chat|meeting)\b/i,
  /\bbook a (call|meeting|time|demo)\b/i,
  /\bwhat time works\b/i,
  /\breschedule\b/i,
  /\bcalendar invite\b/i,
];

const INTERESTED_PATTERNS = [
  /\binterested\b/i,
  /\blet'?s (chat|talk|connect|meet|schedule)\b/i,
  /\bsend (me )?(more )?(info|information|details)\b/i,
  /\b(pricing|quote|proposal)\b/i,
  /\bsounds good\b/i,
  /\bhappy to (chat|connect|talk)\b/i,
  /\btell me more\b/i,
  /\bwould love to\b/i,
];

const FOLLOW_UP_PATTERNS = [
  /\bfollowing up\b/i,
  /\bfollow up\b/i,
  /\bchecking in\b/i,
  /\bjust wanted to bump\b/i,
  /\bany update\b/i,
];

export class RuleFallbackClassifier {
  classify(input: EmailClassificationInput): EmailClassificationResult {
    const headers = input.headers || [];
    for (const h of headers) {
      const name = h.name.toLowerCase();
      const val = h.value.toLowerCase();
      if (
        (name === "auto-submitted" && val !== "no") ||
        (name === "x-autoreply" && val === "yes") ||
        (name === "precedence" &&
          (val.includes("auto") || val.includes("bulk")))
      ) {
        return {
          category: EmailClassificationCategory.OUT_OF_OFFICE,
          confidence: 0.78,
          priority: EmailPriority.LOW,
          needsReply: false,
          requiresAction: false,
          sentiment: EmailSentiment.NEUTRAL,
          summary: "Automated out-of-office or auto-reply message detected via headers.",
          reason: "Email headers indicate an automated response.",
          suggestedAction: "No immediate reply needed; follow up after return.",
          signals: ["auto_reply_header"],
        };
      }
    }

    const combined = `${input.subject || ""}\n${input.bodyText || ""}`;

    if (OOO_PATTERNS.some((re) => re.test(combined))) {
      return {
        category: EmailClassificationCategory.OUT_OF_OFFICE,
        confidence: 0.76,
        priority: EmailPriority.LOW,
        needsReply: false,
        requiresAction: false,
        sentiment: EmailSentiment.NEUTRAL,
        summary: "Sender appears to be out of office or away from email.",
        reason: "Matched out-of-office phrasing in fallback rules.",
        suggestedAction: "Wait until sender returns before following up.",
        signals: ["out_of_office_phrase"],
      };
    }

    if (
      AUTOMATED_PATTERNS.some((re) => re.test(combined)) ||
      /\b(no-?reply|mailer-daemon)@/i.test(input.from.email)
    ) {
      return {
        category: EmailClassificationCategory.AUTOMATED_NOTIFICATION,
        confidence: 0.74,
        priority: EmailPriority.LOW,
        needsReply: false,
        requiresAction: false,
        sentiment: EmailSentiment.NEUTRAL,
        summary: "Automated system or notification email.",
        reason: "Matched automated sender or notification phrasing.",
        suggestedAction: "Archive or review only if alert requires attention.",
        signals: ["automated_sender"],
      };
    }

    if (SPAM_PATTERNS.some((re) => re.test(combined))) {
      return {
        category: EmailClassificationCategory.SPAM,
        confidence: 0.72,
        priority: EmailPriority.LOW,
        needsReply: false,
        requiresAction: false,
        sentiment: EmailSentiment.NEGATIVE,
        summary: "Message exhibits common spam indicators.",
        reason: "Matched unsolicited spam phrasing.",
        suggestedAction: "Ignore or mark as spam.",
        signals: ["spam_indicator"],
      };
    }

    if (NOT_INTERESTED_PATTERNS.some((re) => re.test(combined))) {
      return {
        category: EmailClassificationCategory.NOT_INTERESTED,
        confidence: 0.76,
        priority: EmailPriority.LOW,
        needsReply: false,
        requiresAction: false,
        sentiment: EmailSentiment.NEGATIVE,
        summary: "Sender declined or requested removal from outreach.",
        reason: "Matched explicit opt-out or decline phrasing.",
        suggestedAction: "Respect opt-out and do not send further outreach.",
        signals: ["explicit_decline"],
      };
    }

    if (MEETING_PATTERNS.some((re) => re.test(combined))) {
      return {
        category: EmailClassificationCategory.MEETING_REQUEST,
        confidence: 0.74,
        priority: EmailPriority.MEDIUM,
        needsReply: true,
        requiresAction: true,
        sentiment: EmailSentiment.POSITIVE,
        summary: "Sender appears to be requesting or discussing a meeting/call.",
        reason: "Matched meeting or scheduling phrasing.",
        suggestedAction: "Review availability and reply with meeting times.",
        signals: ["meeting_requested", "response_expected"],
      };
    }

    if (INTERESTED_PATTERNS.some((re) => re.test(combined))) {
      return {
        category: EmailClassificationCategory.INTERESTED,
        confidence: 0.72,
        priority: EmailPriority.MEDIUM,
        needsReply: true,
        requiresAction: true,
        sentiment: EmailSentiment.POSITIVE,
        summary: "Sender expressed interest or requested additional details.",
        reason: "Matched positive interest phrasing.",
        suggestedAction: "Send requested information and propose next steps.",
        signals: ["interest_expressed", "response_expected"],
      };
    }

    if (FOLLOW_UP_PATTERNS.some((re) => re.test(combined))) {
      return {
        category: EmailClassificationCategory.FOLLOW_UP,
        confidence: 0.68,
        priority: EmailPriority.MEDIUM,
        needsReply: true,
        requiresAction: false,
        sentiment: EmailSentiment.NEUTRAL,
        summary: "Sender is following up on a previous conversation.",
        reason: "Matched follow-up phrasing.",
        suggestedAction: "Review thread context and respond.",
        signals: ["follow_up_phrase", "response_expected"],
      };
    }

    if ((input.bodyText || "").includes("?")) {
      return {
        category: EmailClassificationCategory.QUESTION,
        confidence: 0.62,
        priority: EmailPriority.MEDIUM,
        needsReply: true,
        requiresAction: false,
        sentiment: EmailSentiment.NEUTRAL,
        summary: "Message contains a question that may require a response.",
        reason: "Detected question mark in fallback rules.",
        suggestedAction: "Review message and answer sender question.",
        signals: ["question_detected"],
      };
    }

    return {
      category: EmailClassificationCategory.OTHER,
      confidence: 0.55,
      priority: EmailPriority.LOW,
      needsReply: false,
      requiresAction: false,
      sentiment: EmailSentiment.NEUTRAL,
      summary: "Fallback classifier could not determine a specific intent.",
      reason: "No strong rule patterns matched.",
      suggestedAction: "Review message manually.",
      signals: ["fallback_unmatched"],
    };
  }
}

export const ruleFallbackClassifier = new RuleFallbackClassifier();
