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
  });

  describe('verifyAccessToken', () => {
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
  });
});
