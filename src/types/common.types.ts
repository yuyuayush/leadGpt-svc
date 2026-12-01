export interface AppEnv {
  nodeEnv: string;
  port: number;
  mongodbUri: string;
  redisUrl: string;
  frontendUrl: string;
  backendUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  jwtRefreshSecret: string;
  jwtRefreshExpiresIn: string;
  allowedOperatorEmail?: string;
  operatorEmail: string;
  operatorPassword: string;
  operatorName: string;
  nylasApiUri: string;
  nylasClientId: string;
  nylasApiKey: string;
  nylasCallbackUrl: string;
  nylasWebhookSecret?: string;
  nylasRequestTimeoutMs: number;
  dryRun: boolean;
  workerConcurrency: number;
  maxSendAttempts: number;
  leaseDurationMs: number;
  reconciliationIntervalMs: number;
  groqApiKey?: string;
  groqModel: string;
  groqTimeoutMs: number;
  emailClassificationEnabled: boolean;
  emailClassificationMaxRetries: number;
  emailClassificationFallbackToRules: boolean;
  emailClassificationBodyLimit: number;
  emailClassificationAcceptConfidence: number;
  emailClassificationReviewConfidence: number;
}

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

export interface TemplateContext {
  firstName?: string;
  lastName?: string;
  email: string;
  company?: string;
  title?: string;
}
