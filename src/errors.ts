export type CaskkeepError = Error & {
  readonly status: number;
  readonly code: string;
};

export function caskkeepError(status: number, code: string, message: string): CaskkeepError {
  const error = new Error(message) as CaskkeepError;
  error.name = 'CaskkeepError';
  Object.defineProperty(error, 'status', { value: status });
  Object.defineProperty(error, 'code', { value: code });
  return error;
}

export function isCaskkeepError(error: unknown): error is CaskkeepError {
  return (
    error instanceof Error &&
    error.name === 'CaskkeepError' &&
    'status' in error &&
    typeof error.status === 'number' &&
    'code' in error &&
    typeof error.code === 'string'
  );
}
