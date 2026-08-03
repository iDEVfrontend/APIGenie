import { Body, Controller, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { LogoutDto } from './dto/logout.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(@Body() dto: RegisterDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.writeSession(await this.authService.register(dto, this.metadata(request)), response);
  }

  @Post('login')
  async login(@Body() dto: LoginDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.writeSession(await this.authService.login(dto, this.metadata(request)), response);
  }

  @Post('refresh')
  async refresh(@Body() dto: RefreshTokenDto | undefined, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const refreshToken = this.readRefreshToken(request, dto?.refreshToken);
    return this.writeSession(await this.authService.refresh(refreshToken, this.metadata(request)), response);
  }

  @Post('logout')
  async logout(@Body() dto: LogoutDto | undefined, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const refreshToken = this.readRefreshToken(request, dto?.refreshToken);
    const result = await this.authService.logout(refreshToken);
    response.clearCookie('apigenie.refresh', { path: '/api/auth' });
    return result;
  }

  private metadata(request: Request) {
    return {
      userAgent: request.headers['user-agent'],
      ipAddress: request.ip,
    };
  }

  private writeSession(session: { refreshToken: string; accessToken: string; user: unknown }, response: Response) {
    response.cookie('apigenie.refresh', session.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/auth',
      maxAge: 1000 * 60 * 60 * 24 * 30,
    });
    const { refreshToken: _refreshToken, ...publicSession } = session;
    return publicSession;
  }

  private readRefreshToken(request: Request, legacyToken?: string) {
    const cookie = request.headers.cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('apigenie.refresh='))
      ?.slice('apigenie.refresh='.length);
    return cookie ? decodeURIComponent(cookie) : legacyToken ?? '';
  }
}
