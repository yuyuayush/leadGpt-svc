export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly isOperational: boolean;

  constructor(
    message: string,
    statusCode = 500,
    code = "INTERNAL_ERROR",
    isOperational = true
  ) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, code = "BAD_REQUEST") {
    super(message, 400, code);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required", code = "UNAUTHORIZED") {
    super(message, 401, code);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Access denied", code = "FORBIDDEN") {
    super(message, 403, code);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found", code = "NOT_FOUND") {
    super(message, 404, code);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code = "CONFLICT") {
    super(message, 409, code);
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = "Service temporarily unavailable", code = "SERVICE_UNAVAILABLE") {
    super(message, 503, code);
  }
}

export class BadGatewayError extends AppError {
  constructor(message = "Upstream provider error", code = "BAD_GATEWAY") {
    super(message, 502, code);
  }
}

export class NylasApiError extends AppError {
  public readonly providerStatus: number;
  public readonly isTransient: boolean;

  constructor(
    message: string,
    providerStatus: number,
    code = "NYLAS_API_ERROR",
    isTransient = false
  ) {
    const httpStatus = isTransient ? 502 : providerStatus >= 400 && providerStatus < 500 ? 400 : 502;
    super(message, httpStatus, code);
    this.providerStatus = providerStatus;
    this.isTransient = isTransient;
  }
}

export class GroqProviderError extends AppError {
  public readonly providerStatus: number;
  public readonly isRetryable: boolean;

  constructor(
    message: string,
    providerStatus: number,
    code = "GROQ_PROVIDER_ERROR",
    isRetryable = false
  ) {
    const httpStatus =
      providerStatus === 429
        ? 429
        : providerStatus === 401 || providerStatus === 403
          ? 502
          : isRetryable
            ? 502
            : 400;
    super(message, httpStatus, code);
    this.providerStatus = providerStatus;
    this.isRetryable = isRetryable;
  }
}
