import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { UpsertPayloadLibraryDto } from './dto/upsert-payload-library.dto';

@Injectable()
export class PayloadLibrariesService {
  constructor(private readonly prisma: PrismaService) {}

  upsert(dto: UpsertPayloadLibraryDto) {
    const data = {
      name: dto.name,
      category: dto.category,
      payloads: dto.payloads as Prisma.InputJsonValue,
      version: dto.version ?? '1.0.0',
      isActive: dto.isActive ?? true,
    };
    return dto.id
      ? this.prisma.payloadLibrary.update({ where: { id: dto.id }, data })
      : this.prisma.payloadLibrary.create({ data });
  }

  findAll(category?: string) {
    return this.prisma.payloadLibrary.findMany({
      where: { category, isActive: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  versions(category: string) {
    return this.prisma.payloadLibrary.findMany({
      where: { category },
      select: { id: true, name: true, category: true, version: true, isActive: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    });
  }
}
