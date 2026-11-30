import { parse } from "csv-parse/sync";
import { BadRequestError } from "./errors";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PLACEHOLDER_DOMAINS = new Set(["example.com", "example.org", "example.net"]);

export interface ParsedProspectRow {
  rowNumber: number;
  firstName?: string;
  lastName?: string;
  email: string;
  emailNormalized: string;
  company?: string;
  title?: string;
}

export interface CsvImportValidationError {
  rowNumber: number;
  email?: string;
  reason: string;
}

export interface CsvParseResult {
  validRows: ParsedProspectRow[];
  skippedDuplicates: number;
  errors: CsvImportValidationError[];
}

export function parseProspectsCsv(
  buffer: Buffer,
  options: { allowPlaceholderDomains?: boolean } = {}
): CsvParseResult {
  if (!buffer || buffer.length === 0) {
    throw new BadRequestError("CSV file is empty", "EMPTY_CSV");
  }

  let records: Record<string, string>[];
  try {
    records = parse(buffer, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
    });
  } catch (err) {
    throw new BadRequestError(
      `Invalid CSV format: ${err instanceof Error ? err.message : "parse error"}`,
      "INVALID_CSV"
    );
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new BadRequestError("CSV contains no data rows", "EMPTY_CSV");
  }

  const seenEmails = new Set<string>();
  const validRows: ParsedProspectRow[] = [];
  const errors: CsvImportValidationError[] = [];
  let skippedDuplicates = 0;

  records.forEach((rawRow, idx) => {
    const rowNumber = idx + 2; // 1-indexed + header row
    const emailRaw = (rawRow.email || rawRow.Email || "").trim();
    const emailNormalized = emailRaw.toLowerCase();

    if (!emailRaw || !EMAIL_REGEX.test(emailNormalized)) {
      errors.push({
        rowNumber,
        email: emailRaw || undefined,
        reason: "Invalid or missing email address",
      });
      return;
    }

    const domain = emailNormalized.split("@")[1];
    if (!options.allowPlaceholderDomains && PLACEHOLDER_DOMAINS.has(domain)) {
      errors.push({
        rowNumber,
        email: emailRaw,
        reason: "Placeholder domain is not allowed; use controlled test addresses",
      });
      return;
    }

    if (seenEmails.has(emailNormalized)) {
      skippedDuplicates += 1;
      return;
    }
    seenEmails.add(emailNormalized);

    validRows.push({
      rowNumber,
      firstName: (rawRow.firstName || rawRow.first_name || "").trim() || undefined,
      lastName: (rawRow.lastName || rawRow.last_name || "").trim() || undefined,
      email: emailRaw,
      emailNormalized,
      company: (rawRow.company || rawRow.Company || "").trim() || undefined,
      title: (rawRow.title || rawRow.Title || "").trim() || undefined,
    });
  });

  return { validRows, skippedDuplicates, errors };
}
