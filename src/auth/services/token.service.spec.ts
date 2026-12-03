import * as crypto from 'crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { TokenService } from './token.service';

describe('TokenService', () => {
  let service: TokenService;
  let jwtService: JwtService;

  const testSecret =
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_SECRET: testSecret,
              JWT_EXPIRES_IN: '15m',
            }),
          ],
        }),
        JwtModule.register({
          secret: testSecret,
          signOptions: { expiresIn: '15m', algorithm: 'HS256' },
        }),
      ],
      providers: [TokenService],
    }).compile();

    service = module.get<TokenService>(TokenService);
    jwtService = module.get<JwtService>(JwtService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('signAccessToken', () => {
    it('should sign an access token with HS256 containing sub, role, and sid', async () => {
      const payload = {
        sub: 'usr_pat_123',
        role: Role.PATIENT,
        sid: 'sess_abc456',
      };

      const token = await service.signAccessToken(payload);
      expect(typeof token).toBe('string');
      expect(token.split('.')).toHaveLength(3);

      const decoded = jwtService.decode<Record<string, unknown>>(token);
      expect(decoded.sub).toBe(payload.sub);
      expect(decoded.role).toBe(Role.PATIENT);
      expect(decoded.sid).toBe(payload.sid);
      expect(typeof decoded.iat).toBe('number');
      expect(typeof decoded.exp).toBe('number');

      // Verify no sensitive personal information leaked into payload
      expect(decoded.phone).toBeUndefined();
      expect(decoded.name).toBeUndefined();
    });

    it('should throw UnauthorizedException if sub is missing or empty', async () => {
      await expect(
        service.signAccessToken({
          sub: '',
          role: Role.PATIENT,
          sid: 'sess_1',
        }),
      ).rejects.toThrow(UnauthorizedException);

      await expect(
        service.signAccessToken({
          sub: '   ',
          role: Role.PATIENT,
          sid: 'sess_1',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if sid is missing or empty', async () => {
      await expect(
        service.signAccessToken({
          sub: 'usr_1',
          role: Role.STAFF,
          sid: '',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException if role is invalid', async () => {
      await expect(
        service.signAccessToken({
          sub: 'usr_1',
          role: 'SUPERADMIN' as unknown as Role,
          sid: 'sess_1',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException instead of TypeError for non-object payloads', async () => {
      await expect(
        service.signAccessToken(
          null as unknown as Parameters<TokenService['signAccessToken']>[0],
        ),
      ).rejects.toThrow(UnauthorizedException);

      await expect(
        service.signAccessToken(['usr_1'] as unknown as Parameters<
          TokenService['signAccessToken']
        >[0]),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('verifyAccessToken', () => {
    const signRawHsJwt = (
      header: Record<string, unknown>,
      payload: unknown,
      algorithm: 'sha256' | 'sha384' | 'sha512' | 'none' = 'sha256',
    ): string => {
      const encodedHeader = Buffer.from(JSON.stringify(header)).toString(
        'base64url',
      );
      const encodedPayload = Buffer.from(JSON.stringify(payload)).toString(
        'base64url',
      );
      const signingInput = `${encodedHeader}.${encodedPayload}`;
      const signature =
        algorithm === 'none'
          ? ''
          : crypto
              .createHmac(algorithm, testSecret)
              .update(signingInput)
              .digest('base64url');
      return `${signingInput}.${signature}`;
    };

    it('should verify a valid access token and return claims', async () => {
      const payload = {
        sub: 'usr_staff_99',
        role: Role.STAFF,
        sid: 'sess_staff_88',
      };

      const token = await service.signAccessToken(payload);
      const verified = await service.verifyAccessToken(token);

      expect(verified.sub).toBe(payload.sub);
      expect(verified.role).toBe(Role.STAFF);
      expect(verified.sid).toBe(payload.sid);
      expect(typeof verified.iat).toBe('number');
      expect(typeof verified.exp).toBe('number');
    });

    it('should throw UnauthorizedException if token signature is tampered', async () => {
      const token = await service.signAccessToken({
        sub: 'usr_1',
        role: Role.PATIENT,
        sid: 'sess_1',
      });

      const parts = token.split('.');
      // Tamper with payload
      const tamperedPayload = Buffer.from(
        JSON.stringify({ sub: 'usr_hacked', role: Role.ADMIN, sid: 'sess_1' }),
      ).toString('base64url');
      const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

      await expect(service.verifyAccessToken(tamperedToken)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException if token is signed with a different secret', async () => {
      const rogueJwtService = new JwtService({
        secret: 'wrong-secret-0123456789abcdef0123456789abcdef',
      });
      const rogueToken = await rogueJwtService.signAsync(
        { sub: 'usr_1', role: Role.ADMIN, sid: 'sess_1' },
        { algorithm: 'HS256', expiresIn: '15m' },
      );

      await expect(service.verifyAccessToken(rogueToken)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException if token has expired', async () => {
      const expiredToken = await jwtService.signAsync(
        { sub: 'usr_1', role: Role.PATIENT, sid: 'sess_1' },
        { algorithm: 'HS256', expiresIn: '-1s' },
      );

      await expect(service.verifyAccessToken(expiredToken)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException if token payload is missing required claims', async () => {
      const incompleteToken = await jwtService.signAsync(
        { sub: 'usr_1' }, // Missing role and sid
        { algorithm: 'HS256', expiresIn: '15m' },
      );

      await expect(service.verifyAccessToken(incompleteToken)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException if token is signed with alg: none', async () => {
      const noneToken = signRawHsJwt(
        { alg: 'none', typ: 'JWT' },
        {
          sub: 'usr_1',
          role: Role.PATIENT,
          sid: 'sess_1',
          exp: Math.floor(Date.now() / 1000) + 900,
        },
        'none',
      );

      await expect(service.verifyAccessToken(noneToken)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException if token is signed with HS384 or HS512', async () => {
      const exp = Math.floor(Date.now() / 1000) + 900;
      const hs384Token = signRawHsJwt(
        { alg: 'HS384', typ: 'JWT' },
        { sub: 'usr_1', role: Role.PATIENT, sid: 'sess_1', exp },
        'sha384',
      );
      const hs512Token = signRawHsJwt(
        { alg: 'HS512', typ: 'JWT' },
        { sub: 'usr_1', role: Role.PATIENT, sid: 'sess_1', exp },
        'sha512',
      );

      await expect(service.verifyAccessToken(hs384Token)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(service.verifyAccessToken(hs512Token)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException if token is missing an exp claim', async () => {
      const noExpToken = signRawHsJwt(
        { alg: 'HS256', typ: 'JWT' },
        {
          sub: 'usr_1',
          role: Role.PATIENT,
          sid: 'sess_1',
          iat: Math.floor(Date.now() / 1000),
        },
        'sha256',
      );

      await expect(service.verifyAccessToken(noExpToken)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException for null, string, numeric, and array payloads', async () => {
      const nonObjectPayloads = [null, 'hello', 123, ['usr_1', Role.PATIENT]];

      for (const malformedPayload of nonObjectPayloads) {
        const token = signRawHsJwt(
          { alg: 'HS256', typ: 'JWT' },
          malformedPayload,
          'sha256',
        );

        await expect(service.verifyAccessToken(token)).rejects.toThrow(
          UnauthorizedException,
        );
      }
    });

    it('should exclude arbitrary extra claims from the verified payload result', async () => {
      const tokenWithExtraClaims = await jwtService.signAsync(
        {
          sub: 'usr_pat_42',
          role: Role.PATIENT,
          sid: 'sess_42',
          phone: '+919876543210',
          isAdmin: true,
          customClaim: 'unexpected',
        },
        { algorithm: 'HS256', expiresIn: '15m' },
      );

      const verified = await service.verifyAccessToken(tokenWithExtraClaims);

      expect(Object.keys(verified).sort()).toEqual([
        'exp',
        'iat',
        'role',
        'sid',
        'sub',
      ]);
      expect(verified).toEqual({
        sub: 'usr_pat_42',
        role: Role.PATIENT,
        sid: 'sess_42',
        iat: expect.any(Number) as number,
        exp: expect.any(Number) as number,
      });
      expect(
        (verified as unknown as Record<string, unknown>).phone,
      ).toBeUndefined();
      expect(
        (verified as unknown as Record<string, unknown>).isAdmin,
      ).toBeUndefined();
      expect(
        (verified as unknown as Record<string, unknown>).customClaim,
      ).toBeUndefined();
    });
  });
});
