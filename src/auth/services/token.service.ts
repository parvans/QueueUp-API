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
   * Requires a valid numeric exp claim and projects only allowed JwtPayload fields.
   * Throws UnauthorizedException on tampered signatures, expired tokens, or malformed claims.
   */
  async verifyAccessToken(token: string): Promise<JwtPayload> {
    try {
      const decoded = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: this.jwtSecret,
        algorithms: ['HS256'],
      });

      this.assertValidClaims(decoded);

      if (typeof decoded.exp !== 'number' || !Number.isFinite(decoded.exp)) {
        throw new UnauthorizedException(
          'Token payload is missing a valid "exp" claim',
        );
      }

      return {
        sub: decoded.sub,
        role: decoded.role,
        sid: decoded.sid,
        ...(typeof decoded.iat === 'number' && Number.isFinite(decoded.iat)
          ? { iat: decoded.iat }
          : {}),
        exp: decoded.exp,
      };
    } catch (err: unknown) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }

  /**
   * Asserts claim presence and validity.
   * Rejects null, undefined, arrays, and non-object payloads using UnauthorizedException.
   * Validates non-empty sub and sid string identifiers and Prisma Role membership.
   */
  private assertValidClaims(payload: unknown): asserts payload is JwtPayload {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new UnauthorizedException('Invalid token payload');
    }

    const claims = payload as Partial<JwtPayload>;

    if (
      !claims.sub ||
      typeof claims.sub !== 'string' ||
      claims.sub.trim() === ''
    ) {
      throw new UnauthorizedException(
        'Token payload is missing a valid "sub" claim',
      );
    }
    if (
      !claims.sid ||
      typeof claims.sid !== 'string' ||
      claims.sid.trim() === ''
    ) {
      throw new UnauthorizedException(
        'Token payload is missing a valid "sid" claim',
      );
    }
    if (
      !claims.role ||
      typeof claims.role !== 'string' ||
      !Object.values(Role).includes(claims.role)
    ) {
      throw new UnauthorizedException(
        'Token payload is missing a valid "role" claim',
      );
    }
  }
}
