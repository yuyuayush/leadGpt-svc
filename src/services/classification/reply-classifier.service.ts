import { ReplyClassification } from "../../constants/enums/webhook.enums";

export interface ClassificationInput {
  subject?: string;
  bodyText?: string;
  headers?: Array<{ name: string; value: string }>;
}

const OOO_PATTERNS = [
  /\bout of office\b/i,
  /\booo\b/i,
  /\bautomatic reply\b/i,
  /\bauto[-\s]?reply\b/i,
  /\baway from (my )?(desk|email|office)\b/i,
  /\bon (vacation|leave|pto|holiday)\b/i,
  /\bcurrently unavailable\b/i,
  /\bwill respond when i return\b/i,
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

const INTERESTED_PATTERNS = [
  /\binterested\b/i,
  /\blet'?s (chat|talk|connect|meet|schedule)\b/i,
  /\bschedule a call\b/i,
  /\bbook a (call|meeting|time|demo)\b/i,
  /\bsend (me )?(more )?(info|information|details)\b/i,
  /\bsounds good\b/i,
  /\bhappy to (chat|connect|talk)\b/i,
  /\btell me more\b/i,
  /\bwould love to\b/i,
  /\bwhat time works\b/i,
];

export class ReplyClassifierService {
  classify(input: ClassificationInput): ReplyClassification {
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
        return ReplyClassification.OOO_AUTOMATED;
      }
    }

    const combined = `${input.subject || ""}\n${input.bodyText || ""}`;

    if (OOO_PATTERNS.some((re) => re.test(combined))) {
      return ReplyClassification.OOO_AUTOMATED;
    }

    if (NOT_INTERESTED_PATTERNS.some((re) => re.test(combined))) {
      return ReplyClassification.NOT_INTERESTED;
    }

    if (INTERESTED_PATTERNS.some((re) => re.test(combined))) {
      return ReplyClassification.INTERESTED;
    }

    return ReplyClassification.OTHER;
  }
}

export const replyClassifierService = new ReplyClassifierService();
export const classifyReply = (input: ClassificationInput) =>
  replyClassifierService.classify(input);
