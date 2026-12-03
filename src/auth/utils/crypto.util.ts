import * as crypto from 'crypto';

const HEX_64_REGEX = /^[0-9a-f]{64}$/i;

/**
 * Generates a cryptographically secure 6-digit numeric OTP string (100000 - 999999).
 * Upper bound is exclusive, ensuring uniform distribution across [100000, 999999].
 */
export function generateOtp(): string {
  return crypto.randomInt(100_000, 1_000_000).toString();
}

/**
 * Computes an HMAC-SHA256 digest binding the normalized phone number to the OTP.
 * Format: HMAC-SHA256(phone + ":" + otp, pepper) -> 64-char lowercase hex string.
 */
export function hashOtp(phone: string, otp: string, pepper: string): string {
  return crypto
    .createHmac('sha256', pepper)
    .update(`${phone}:${otp}`)
    .digest('hex');
}

/**
 * Compares two 64-character hexadecimal SHA-256 digests in constant time.
 * Validates hexadecimal format and compares 32-byte buffers using crypto.timingSafeEqual.
 * Specifically designed for fixed 32-byte cryptographic digests.
 */
export function verifyDigestEqual(
  computedHex: string,
  expectedHex: string,
): boolean {
  if (
    typeof computedHex !== 'string' ||
    typeof expectedHex !== 'string' ||
    !HEX_64_REGEX.test(computedHex) ||
    !HEX_64_REGEX.test(expectedHex)
  ) {
    return false;
  }

  const computedBuf = Buffer.from(computedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  return crypto.timingSafeEqual(computedBuf, expectedBuf);
}

/**
 * Validates a candidate OTP against a stored 64-character HMAC digest.
 * Recomputes HMAC with recipient phone binding and executes fixed-length constant-time comparison.
 */
export function verifyOtpHash(
  phone: string,
  candidateOtp: string,
  pepper: string,
  expectedHash: string,
): boolean {
  const computedHash = hashOtp(phone, candidateOtp, pepper);
  return verifyDigestEqual(computedHash, expectedHash);
}

/**
 * Generates a cryptographically secure opaque refresh token (48 random bytes encoded as base64url).
 * Yields 384 bits of cryptographic entropy in a 64-character URL-safe string.
 */
export function generateRefreshToken(): string {
  return crypto.randomBytes(48).toString('base64url');
}

/**
 * Computes a SHA-256 digest of a refresh token for safe database storage.
 * Format: SHA-256(token) -> 64-char lowercase hex string.
 */
export function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
