export interface AuthenticatedUser {
  userId: string;
  agencyId: string;
  email: string;
  roles: string[];
  permissions: string[];
}

export interface JwtPayload {
  sub: string;
  agencyId: string;
  email: string;
  roles: string[];
  permissions: string[];
}
