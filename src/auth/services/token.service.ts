import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import type { JwtPayload } from '../interfaces/jwt-payload.interface';

@Injectable()
export class TokenService {
  private readonly jwtSecret: string;
  private readonly jwtExpiresIn: string;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    this.jwtSecret = this.configService.getOrThrow<string>('JWT_SECRET');
    this.jwtExpiresIn =
      this.configService.get<string>('JWT_EXPIRES_IN') || '15m';
  }

  /**
   * Signs a short-lived access token using HS256.
   * Restricts payload to sub, role, and sid.
   */
  async signAccessToken(
    payload: Omit<JwtPayload, 'iat' | 'exp'>,
  ): Promise<string> {
    this.assertValidClaims(payload);

    return this.jwtService.signAsync(
      {
        sub: payload.sub,
        role: payload.role,
        sid: payload.sid,
      },
      {
        secret: this.jwtSecret,
        expiresIn: this.jwtExpiresIn as JwtSignOptions['expiresIn'],
        algorithm: 'HS256',
      },
    );
  }

  /**
   * Verifies an access token strictly enforcing HS256 and validating payload claims.
   * Throws UnauthorizedException on tampered signatures, expired tokens, or malformed claims.
   */
  async verifyAccessToken(token: string): Promise<JwtPayload> {
    try {
      const decoded = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: this.jwtSecret,
        algorithms: ['HS256'],
      });

      this.assertValidClaims(decoded);
      return decoded;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }

  /**
   * Asserts claim presence and validity.
   * Validates non-empty sub and sid string identifiers and Prisma Role membership.
   */
  private assertValidClaims(payload: Partial<JwtPayload>): void {
    if (
      !payload.sub ||
      typeof payload.sub !== 'string' ||
      payload.sub.trim() === ''
    ) {
      throw new UnauthorizedException(
        'Token payload is missing a valid "sub" claim',
      );
    }
    if (
      !payload.sid ||
      typeof payload.sid !== 'string' ||
      payload.sid.trim() === ''
    ) {
      throw new UnauthorizedException(
        'Token payload is missing a valid "sid" claim',
      );
    }
    if (!payload.role || !Object.values(Role).includes(payload.role)) {
      throw new UnauthorizedException(
        'Token payload is missing a valid "role" claim',
      );
    }
  }
}
