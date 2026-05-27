import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcryptjs';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto, metadata?: { userAgent?: string; ipAddress?: string }) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (existing) {
      throw new BadRequestException('Email is already registered');
    }

    const user = await this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase(),
        passwordHash: await hash(dto.password, 12),
        fullName: dto.fullName,
      },
      select: { id: true, email: true, fullName: true, role: true, createdAt: true },
    });

    return {
      user,
      ...(await this.issueTokenPair(user.id, user.email, user.role, metadata)),
    };
  }

  async login(dto: LoginDto, metadata?: { userAgent?: string; ipAddress?: string }) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (!user || !(await compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return {
      user: { id: user.id, email: user.email, fullName: user.fullName, role: user.role },
      ...(await this.issueTokenPair(user.id, user.email, user.role, metadata)),
    };
  }

  async refresh(refreshToken: string, metadata?: { userAgent?: string; ipAddress?: string }) {
    const tokenRecords = await this.prisma.refreshToken.findMany({
      where: { revokedAt: null, expiresAt: { gt: new Date() } },
      include: { user: true },
    });

    for (const record of tokenRecords) {
      if (await compare(refreshToken, record.tokenHash)) {
        await this.prisma.refreshToken.update({
          where: { id: record.id },
          data: { revokedAt: new Date() },
        });
        return this.issueTokenPair(record.user.id, record.user.email, record.user.role, metadata);
      }
    }

    throw new UnauthorizedException('Invalid refresh token');
  }

  async logout(refreshToken: string) {
    const tokenRecords = await this.prisma.refreshToken.findMany({
      where: { revokedAt: null },
    });
    for (const record of tokenRecords) {
      if (await compare(refreshToken, record.tokenHash)) {
        await this.prisma.refreshToken.update({
          where: { id: record.id },
          data: { revokedAt: new Date() },
        });
      }
    }
    return { success: true };
  }

  private sign(id: string, email: string, role: string): string {
    return this.jwtService.sign({ sub: id, email, role });
  }

  private async issueTokenPair(
    id: string,
    email: string,
    role: string,
    metadata?: { userAgent?: string; ipAddress?: string },
  ) {
    const refreshToken = randomUUID();
    await this.prisma.refreshToken.create({
      data: {
        userId: id,
        tokenHash: await hash(refreshToken, 12),
        userAgent: metadata?.userAgent,
        ipAddress: metadata?.ipAddress,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
      },
    });
    return {
      accessToken: this.sign(id, email, role),
      refreshToken,
    };
  }
}
