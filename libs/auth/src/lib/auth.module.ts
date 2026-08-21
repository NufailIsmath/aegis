import { DynamicModule, Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './jwt.strategy.js';

export interface AuthModuleOptions {
  jwtSecret: string;
  jwtExpiresIn: string;
}

@Global()
@Module({})
export class AuthModule {
  static forRoot(options: AuthModuleOptions): DynamicModule {
    return {
      module: AuthModule,
      imports: [
        PassportModule,
        JwtModule.register({
          secret: options.jwtSecret,
          signOptions: { expiresIn: options.jwtExpiresIn as `${number}${'s' | 'm' | 'h' | 'd'}` },
        }),
      ],
      providers: [
        {
          provide: JwtStrategy,
          useFactory: () => new JwtStrategy(options.jwtSecret),
        },
      ],
      exports: [PassportModule, JwtModule],
    };
  }
}
