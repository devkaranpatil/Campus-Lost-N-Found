/**
 * Contains request validation rules for claim.
 *
 * File: backend/src/validators/claim.validator.ts
 */

export interface ClaimInput {
  studentName: string;
  contactNumber: string;
  rollNumber?: string;
  studyYear?: string;
  message?: string;
}

const readString = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

export const validateClaimInput = (
  body: Record<string, unknown>
): { valid: boolean; errors: string[]; data: ClaimInput } => {
  const errors: string[] = [];

  const studentName = readString(body.studentName);
  if (!studentName) errors.push('Your name is required');
  if (studentName && studentName.length > 80) {
    errors.push('Name cannot exceed 80 characters');
  }

  const contactNumber = readString(body.contactNumber);
  if (!contactNumber) errors.push('A contact number is required');
  if (contactNumber && contactNumber.length > 40) {
    errors.push('Contact number cannot exceed 40 characters');
  }

  const rollNumber = readString(body.rollNumber) || undefined;
  const studyYear = readString(body.studyYear) || undefined;

  const message = readString(body.message);
  if (message && message.length > 500) {
    errors.push('Message cannot exceed 500 characters');
  }

  return {
    valid: errors.length === 0,
    errors,
    data: {
      studentName,
      contactNumber,
      rollNumber,
      studyYear,
      message: message || undefined,
    },
  };
};
