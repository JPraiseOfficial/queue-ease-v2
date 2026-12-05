import { Module } from '@nestjs/common';
import { CommonModule } from '../../common/common.module.js';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { AuthEmailService } from './auth-email.service.js';
import { ACCESS_TOKEN_EXPIRES_IN } from './auth.constants.js';
import { UserModule } from '../user/user.module.js';
import { OrganizationModule } from '../organization/organization.module.js';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { EnvConfig } from '../../core/config/configuration.js';

@Module({
  imports: [
    CommonModule,
    UserModule,
    OrganizationModule,
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: async (config: ConfigService<EnvConfig, true>) => ({
        secret: config.get('jwt.secret', { infer: true }),
        signOptions: {
          expiresIn: ACCESS_TOKEN_EXPIRES_IN,
        },
      }),
    }),
  ],
  providers: [AuthService, AuthEmailService],
  controllers: [AuthController],
})
export class AuthModule {}
