export type OmniQrErrorCode =
  'EMPTY_INPUT' | 'TOO_LONG' | 'ENCODING_FAILED' | 'INVALID_OPTIONS' | 'INVALID_FIELD';

/**
 * Error raised by OmniQR core primitives. Messages are safe to show to users and
 * never include the payload itself.
 */
export class OmniQrError extends Error {
  readonly code: OmniQrErrorCode;

  constructor(code: OmniQrErrorCode, message: string) {
    super(message);
    this.name = 'OmniQrError';
    this.code = code;
  }
}
