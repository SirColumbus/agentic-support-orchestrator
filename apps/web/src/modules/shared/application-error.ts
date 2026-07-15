export type ApplicationErrorCode =
  | 'AUTHENTICATION_REQUIRED'
  | 'EMAIL_VERIFICATION_REQUIRED'
  | 'MFA_REQUIRED'
  | 'PERMISSION_DENIED'
  | 'RESOURCE_NOT_FOUND'
  | 'STATE_CONFLICT'
  | 'VALIDATION_FAILED'
  | 'RATE_LIMITED'
  | 'ORIGIN_REJECTED'
  | 'CSRF_REJECTED'
  | 'PROVIDER_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export class ApplicationError extends Error {
  readonly code: ApplicationErrorCode;
  readonly status: number;

  constructor(code: ApplicationErrorCode, message: string, status: number) {
    super(message);
    this.name = 'ApplicationError';
    this.code = code;
    this.status = status;
  }
}
