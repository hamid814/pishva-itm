import { isValidLegalId, isValidNaturalId } from './iranianId.js';

// Synthetic identifiers for development. Reuse the application's checksum rules.
export function seedNationalId(index, legal = false) {
  const prefix = String((legal ? 1012340000 : 123400000) + index);
  const valid = legal ? isValidLegalId : isValidNaturalId;
  for (let digit = 0; digit < 10; digit++) {
    const id = prefix + digit;
    if (valid(id)) return id;
  }
  throw new Error('Cannot generate a valid test identifier.');
}
