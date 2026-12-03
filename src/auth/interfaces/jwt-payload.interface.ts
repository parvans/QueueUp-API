import type { Role } from '@prisma/client';

export interface JwtPayload {
  sub: string;
  role: Role;
  sid: string;
  iat?: number;
  exp?: number;
}
