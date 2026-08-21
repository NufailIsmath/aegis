import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcryptjs';
import { Repository } from 'typeorm';
import { AuthenticatedUser, JwtPayload } from '@org/auth';
import { AgencyEntity } from '../entities/agency.entity.js';
import { RoleEntity } from '../entities/role.entity.js';
import { UserEntity } from '../entities/user.entity.js';
import { BootstrapDto } from './dto/bootstrap.dto.js';
import { LoginDto } from './dto/login.dto.js';

const ADMIN_PERMISSIONS = [
  'case:read',
  'case:write',
  'label:edit',
  'document:upload',
  'document:read',
  'entity:flag',
  'trace:run',
  'export:dossier',
  'audit:read',
];

const BCRYPT_ROUNDS = 12;

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(UserEntity) private readonly users: Repository<UserEntity>,
    @InjectRepository(AgencyEntity) private readonly agencies: Repository<AgencyEntity>,
    @InjectRepository(RoleEntity) private readonly roles: Repository<RoleEntity>,
    private readonly jwtService: JwtService,
  ) {}

  /** Only succeeds once - the moment a second user exists, this is closed off. */
  async bootstrap(dto: BootstrapDto): Promise<{ accessToken: string }> {
    const existingUserCount = await this.users.count();
    if (existingUserCount > 0) {
      throw new ConflictException('Bootstrap already completed - use /auth/login instead');
    }

    const agency = await this.agencies.save(this.agencies.create({ name: dto.agencyName }));
    const adminRole = await this.roles.save(
      this.roles.create({ name: 'admin', permissions: ADMIN_PERMISSIONS }),
    );
    const user = await this.users.save(
      this.users.create({
        email: dto.email,
        passwordHash: await hash(dto.password, BCRYPT_ROUNDS),
        agency,
        role: adminRole,
      }),
    );

    return { accessToken: this.issueToken(this.toAuthenticatedUser(user)) };
  }

  async login(dto: LoginDto): Promise<{ accessToken: string }> {
    const user = await this.users.findOne({ where: { email: dto.email } });
    if (!user || !(await compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return { accessToken: this.issueToken(this.toAuthenticatedUser(user)) };
  }

  refresh(currentUser: AuthenticatedUser): { accessToken: string } {
    return { accessToken: this.issueToken(currentUser) };
  }

  private issueToken(user: AuthenticatedUser): string {
    const payload: JwtPayload = {
      sub: user.userId,
      agencyId: user.agencyId,
      email: user.email,
      roles: user.roles,
      permissions: user.permissions,
    };
    return this.jwtService.sign(payload);
  }

  private toAuthenticatedUser(user: UserEntity): AuthenticatedUser {
    return {
      userId: user.id,
      agencyId: user.agency.id,
      email: user.email,
      roles: [user.role.name],
      permissions: user.role.permissions,
    };
  }
}
