/**
 * Readable message from any thrown value
 * @param error - Caught value
 * @returns Error message
 */
export const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
};

/**
 * Single place to report unexpected errors. Logs to the console by default;
 * connect an error tracker (e.g. Sentry) here to capture them in production.
 * Runs on both server and client.
 * @param error - Caught value
 * @param context - Where the error happened, e.g. {source: 'section', section: 'Banner'}
 */
export const reportError = (
  error: unknown,
  context?: Record<string, unknown>,
) => {
  console.error('[reportError]', context || {}, error);
};
