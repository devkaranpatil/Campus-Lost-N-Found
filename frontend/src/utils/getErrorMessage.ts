/** Readable message from any thrown error (database errors carry their own text). */
export const getErrorMessage = (error: unknown, fallback = 'Something went wrong'): string => {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
};
