/** Returns the trimmed string, or '' for any non-string input. */
export const readString = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';
