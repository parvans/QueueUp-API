import {
  generateOtp,
  hashOtp,
  verifyDigestEqual,
  verifyOtpHash,
  generateRefreshToken,
  hashRefreshToken,
} from './crypto.util';

describe('cryptoUtil', () => {
  const pepper =
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const phone = '+919876543210';

  describe('generateOtp', () => {
    it('should generate 6-digit numeric strings in range [100000, 999999]', () => {
      for (let i = 0; i < 1000; i++) {
        const otp = generateOtp();
        expect(otp).toMatch(/^[0-9]{6}$/);
        const num = parseInt(otp, 10);
        expect(num).toBeGreaterThanOrEqual(100_000);
        expect(num).toBeLessThan(1_000_000);
      }
    });
  });

  describe('hashOtp', () => {
    it('should produce a deterministic 64-character lowercase hex digest', () => {
      const otp = '123456';
      const hash1 = hashOtp(phone, otp, pepper);
      const hash2 = hashOtp(phone, otp, pepper);

      expect(hash1).toBe(hash2);
      expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    });

    it('should produce different hashes for different phone numbers (recipient binding)', () => {
      const otp = '123456';
      const hash1 = hashOtp('+919876543210', otp, pepper);
      const hash2 = hashOtp('+919876543211', otp, pepper);

      expect(hash1).not.toBe(hash2);
    });

    it('should produce different hashes for different OTPs', () => {
      const hash1 = hashOtp(phone, '123456', pepper);
      const hash2 = hashOtp(phone, '654321', pepper);

      expect(hash1).not.toBe(hash2);
    });

    it('should produce different hashes for different peppers', () => {
      const pepper2 =
        'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
      const hash1 = hashOtp(phone, '123456', pepper);
      const hash2 = hashOtp(phone, '123456', pepper2);

      expect(hash1).not.toBe(hash2);
    });
  });

  describe('verifyDigestEqual', () => {
    it('should return true for matching 64-character hex digests', () => {
      const hex1 =
        'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
      const hex2 =
        'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

      expect(verifyDigestEqual(hex1, hex2)).toBe(true);
    });

    it('should return false for different 64-character hex digests', () => {
      const hex1 =
        'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
      const hex2 =
        'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f91';

      expect(verifyDigestEqual(hex1, hex2)).toBe(false);
    });

    it('should return false without throwing when digest length is not 64', () => {
      const valid64 =
        'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
      expect(verifyDigestEqual(valid64, 'short')).toBe(false);
      expect(verifyDigestEqual('short', valid64)).toBe(false);
      expect(verifyDigestEqual(valid64, valid64 + '00')).toBe(false);
      expect(verifyDigestEqual('', '')).toBe(false);
    });

    it('should return false without throwing when digest contains non-hex characters', () => {
      const valid64 =
        'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
      const nonHex64 =
        'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8fzz';

      expect(verifyDigestEqual(valid64, nonHex64)).toBe(false);
      expect(verifyDigestEqual(nonHex64, valid64)).toBe(false);
    });

    it('should return false for non-string inputs', () => {
      const valid64 =
        'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
      expect(verifyDigestEqual(null as unknown as string, valid64)).toBe(false);
      expect(verifyDigestEqual(valid64, undefined as unknown as string)).toBe(
        false,
      );
    });
  });

  describe('verifyOtpHash', () => {
    it('should return true when candidate OTP matches expected hash', () => {
      const otp = '849201';
      const hash = hashOtp(phone, otp, pepper);

      expect(verifyOtpHash(phone, otp, pepper, hash)).toBe(true);
    });

    it('should return false when candidate OTP is incorrect', () => {
      const hash = hashOtp(phone, '849201', pepper);

      expect(verifyOtpHash(phone, '111111', pepper, hash)).toBe(false);
    });

    it('should return false when phone number does not match', () => {
      const otp = '849201';
      const hash = hashOtp(phone, otp, pepper);

      expect(verifyOtpHash('+919999999999', otp, pepper, hash)).toBe(false);
    });

    it('should return false when pepper does not match', () => {
      const otp = '849201';
      const hash = hashOtp(phone, otp, pepper);

      expect(
        verifyOtpHash(
          phone,
          otp,
          'different-pepper-with-32-chars-long-012345',
          hash,
        ),
      ).toBe(false);
    });

    it('should return false when stored hash is invalid', () => {
      expect(verifyOtpHash(phone, '849201', pepper, 'invalid-hash')).toBe(
        false,
      );
    });
  });

  describe('generateRefreshToken & hashRefreshToken', () => {
    it('should generate a 64-character base64url string with 48 bytes entropy', () => {
      const token = generateRefreshToken();

      expect(token).toHaveLength(64);
      expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    });

    it('should generate distinct random tokens on subsequent calls', () => {
      const token1 = generateRefreshToken();
      const token2 = generateRefreshToken();

      expect(token1).not.toBe(token2);
    });

    it('should hash refresh token to a deterministic 64-character hex digest', () => {
      const token = generateRefreshToken();
      const hash1 = hashRefreshToken(token);
      const hash2 = hashRefreshToken(token);

      expect(hash1).toBe(hash2);
      expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    });

    it('should produce distinct hashes for distinct refresh tokens', () => {
      const token1 = generateRefreshToken();
      const token2 = generateRefreshToken();

      expect(hashRefreshToken(token1)).not.toBe(hashRefreshToken(token2));
    });
  });
});
