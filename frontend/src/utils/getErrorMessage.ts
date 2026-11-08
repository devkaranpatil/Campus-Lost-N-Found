import axios from 'axios';

/**
 * Backend error responses look like { message: string }.
 * This pulls that out safely, falling back to a generic message.
 */
export const getErrorMessage = (error: unknown, fallback = 'Something went wrong'): string => {
  if (axios.isAxiosError(error)) {
    return (error.response?.data as { message?: string })?.message || fallback;
  }
  return fallback;
};
