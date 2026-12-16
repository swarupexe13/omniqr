export const ERROR_CORRECTION_LEVELS = ['L', 'M', 'Q', 'H'] as const;

export type ErrorCorrectionLevel = (typeof ERROR_CORRECTION_LEVELS)[number];

export const ERROR_CORRECTION_RECOVERY: Readonly<Record<ErrorCorrectionLevel, number>> = {
  L: 7,
  M: 15,
  Q: 25,
  H: 30,
};

export interface QrMatrix {
  /** Number of modules along one edge (21–177 for QR versions 1–40). */
  readonly size: number;
  /** Row-major module data. A value of 1 is a dark module; 0 is light. */
  readonly modules: readonly Uint8Array[];
  /** QR version, 1–40. */
  readonly version: number;
  readonly errorCorrectionLevel: ErrorCorrectionLevel;
  readonly maskPattern: number | null;
}
