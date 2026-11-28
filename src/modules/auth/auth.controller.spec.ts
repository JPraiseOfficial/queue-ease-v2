import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: {
    login: ReturnType<typeof vi.fn>;
    signup: ReturnType<typeof vi.fn>;
    changePassword: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    authService = {
      login: vi.fn(),
      signup: vi.fn(),
      changePassword: vi.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authService }],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('returns the signup result with the v1 response envelope', async () => {
    const dto = {
      user: {
        name: 'Account Manager',
        email: 'manager@example.com',
        phone: '12345678901',
        password: 'password',
      },
      organization: {
        name: 'Acme',
        email: 'org@example.com',
        phone: '1234567890',
        location: 'Somewhere',
        availability: 'weekdays' as const,
        orgCode: 'ACME',
      },
    };
    const result = { token: 'session-token', user: {}, organization: {} };
    authService.signup.mockResolvedValue(result);

    await expect(controller.signup(dto)).resolves.toEqual({
      status: 'success',
      message: 'User created successfully',
      ...result,
    });
    expect(authService.signup).toHaveBeenCalledWith(dto);
  });

  it('returns the login result with the v1 response envelope', async () => {
    const dto = { email: 'manager@example.com', password: 'password' };
    const result = { token: 'session-token', user: {} };
    authService.login.mockResolvedValue(result);

    await expect(controller.signIn(dto)).resolves.toEqual({
      status: 'success',
      message: 'User Logged in successfully',
      ...result,
    });
    expect(authService.login).toHaveBeenCalledWith(dto.email, dto.password);
  });

  it('changes the authenticated user password', async () => {
    const userId = 'user-1';
    const dto = { oldPassword: 'old password', newPassword: 'new password' };
    authService.changePassword.mockResolvedValue({
      message: 'Password updated successfully',
    });

    await expect(controller.changePassword(userId, dto)).resolves.toEqual({
      status: 'success',
      message: 'Password updated successfully',
    });
    expect(authService.changePassword).toHaveBeenCalledWith('user-1', dto);
  });

  it('returns the v1 logout response', () => {
    expect(controller.logout()).toEqual({
      status: 'success',
      message: 'User logged out successfully',
    });
  });
});
