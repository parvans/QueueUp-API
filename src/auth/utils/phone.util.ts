import { parsePhoneNumberFromString } from 'libphonenumber-js';
import type { CountryCode } from 'libphonenumber-js';
import { BadRequestException } from '@nestjs/common';

/**
 * Validates a phone number using international telephone metadata.
 * Callers in authentication services must explicitly pass DEFAULT_COUNTRY_CODE from ConfigService.
 */
export function isValidPhone(
  rawPhone: string,
  defaultCountry: CountryCode = 'IN',
): boolean {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return false;
  }
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return false;
  }
  const phoneNumber = parsePhoneNumberFromString(trimmed, defaultCountry);
  return !!phoneNumber && phoneNumber.isValid();
}

/**
 * Normalizes a raw phone number into canonical E.164 format (+[country][number]).
 * Callers in authentication services must explicitly pass DEFAULT_COUNTRY_CODE from ConfigService.
 * Throws BadRequestException with a generic error message if invalid.
 * Does not expose raw phone numbers in exception messages or logs.
 */
export function normalizePhone(
  rawPhone: string,
  defaultCountry: CountryCode = 'IN',
): string {
  if (!rawPhone || typeof rawPhone !== 'string') {
    throw new BadRequestException('Phone number is required.');
  }

  const trimmed = rawPhone.trim();
  if (!trimmed) {
    throw new BadRequestException('Phone number is required.');
  }

  const phoneNumber = parsePhoneNumberFromString(trimmed, defaultCountry);

  if (!phoneNumber || !phoneNumber.isValid()) {
    throw new BadRequestException('Invalid phone number format.');
  }

  return phoneNumber.format('E.164');
}
