import { isValidPhone, normalizePhone } from './phone.util';
import { BadRequestException } from '@nestjs/common';

describe('phoneUtil', () => {
  describe('isValidPhone', () => {
    it('should return true for valid Indian numbers', () => {
      expect(isValidPhone('9876543210')).toBe(true);
      expect(isValidPhone('09876543210')).toBe(true);
      expect(isValidPhone('+919876543210')).toBe(true);
      expect(isValidPhone('+91 98765 43210')).toBe(true);
    });

    it('should return true for valid international numbers with country code', () => {
      expect(isValidPhone('+14155552671')).toBe(true); // US
      expect(isValidPhone('+447911123456')).toBe(true); // UK
      expect(isValidPhone('+971501234567')).toBe(true); // UAE
    });

    it('should return true for UK national numbers when defaultCountry is GB', () => {
      expect(isValidPhone('07911 123456', 'GB')).toBe(true);
    });

    it('should return false for invalid numbers and non-strings', () => {
      expect(isValidPhone('123')).toBe(false);
      expect(isValidPhone('abcdef')).toBe(false);
      expect(isValidPhone('')).toBe(false);
      expect(isValidPhone('   ')).toBe(false);
      expect(isValidPhone(null as unknown as string)).toBe(false);
      expect(isValidPhone(undefined as unknown as string)).toBe(false);
    });
  });

  describe('normalizePhone', () => {
    it('should normalize Indian mobile numbers to E.164 format', () => {
      expect(normalizePhone('9876543210')).toBe('+919876543210');
      expect(normalizePhone('09876543210')).toBe('+919876543210');
      expect(normalizePhone('+91 98765 43210')).toBe('+919876543210');
      expect(normalizePhone('  +91-98765-43210  ')).toBe('+919876543210');
    });

    it('should normalize UK mobile numbers preserving trunk prefix when defaultCountry is GB', () => {
      expect(normalizePhone('07911 123456', 'GB')).toBe('+447911123456');
    });

    it('should normalize international numbers with explicit country prefix', () => {
      expect(normalizePhone('+1 (415) 555-2671')).toBe('+14155552671');
      expect(normalizePhone('+44 7911 123456')).toBe('+447911123456');
      expect(normalizePhone('+971 50 123 4567')).toBe('+971501234567');
    });

    it('should throw BadRequestException for missing, whitespace-only, or non-string inputs', () => {
      expect(() => normalizePhone('')).toThrow(
        new BadRequestException('Phone number is required.'),
      );
      expect(() => normalizePhone('   ')).toThrow(
        new BadRequestException('Phone number is required.'),
      );
      expect(() => normalizePhone(null as unknown as string)).toThrow(
        new BadRequestException('Phone number is required.'),
      );
      expect(() => normalizePhone(undefined as unknown as string)).toThrow(
        new BadRequestException('Phone number is required.'),
      );
    });

    it('should throw BadRequestException with generic message and not leak raw phone numbers', () => {
      const rawInvalid = 'invalid-phone-secret-999';
      try {
        normalizePhone(rawInvalid);
        fail('Should have thrown BadRequestException');
      } catch (err) {
        expect(err).toBeInstanceOf(BadRequestException);
        const msg = (err as BadRequestException).message;
        expect(msg).toBe('Invalid phone number format.');
        expect(msg).not.toContain(rawInvalid);
      }
    });

    it('should throw BadRequestException for incomplete numbers', () => {
      expect(() => normalizePhone('12345')).toThrow(BadRequestException);
    });
  });
});
