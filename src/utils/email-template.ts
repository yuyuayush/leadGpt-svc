import { BadRequestError } from "./errors";

const ALLOWED_VARIABLES = new Set([
  "firstName",
  "lastName",
  "email",
  "company",
  "title",
]);

export interface TemplateContext {
  firstName?: string;
  lastName?: string;
  email: string;
  company?: string;
  title?: string;
}

const VARIABLE_PATTERN = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function validateTemplateVariables(template: string): void {
  const matches = template.matchAll(VARIABLE_PATTERN);
  for (const match of matches) {
    const varName = match[1];
    if (!ALLOWED_VARIABLES.has(varName)) {
      throw new BadRequestError(
        `Unsupported template variable "{{${varName}}}". Allowed: ${Array.from(ALLOWED_VARIABLES).join(", ")}`,
        "UNSUPPORTED_TEMPLATE_VARIABLE"
      );
    }
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderEmailTemplate(
  template: string,
  context: TemplateContext,
  options: { htmlEscape?: boolean } = {}
): string {
  validateTemplateVariables(template);

  return template.replace(VARIABLE_PATTERN, (_full, varName: string) => {
    const raw = context[varName as keyof TemplateContext] ?? "";
    const str = String(raw).trim();
    return options.htmlEscape ? escapeHtml(str) : str;
  });
}
