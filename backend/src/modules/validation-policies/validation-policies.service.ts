import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { ProjectsService } from '../projects/projects.service';
import { UpsertValidationPolicyDto } from './dto/upsert-validation-policy.dto';

@Injectable()
export class ValidationPoliciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectsService: ProjectsService,
  ) {}

  async upsert(userId: string, dto: UpsertValidationPolicyDto) {
    if (dto.id) {
      const existing = await this.prisma.validationPolicy.findFirst({
        where: {
          id: dto.id,
          OR: [{ project: { createdBy: userId } }, { endpoint: { project: { createdBy: userId } } }],
        },
      });
      if (!existing) throw new NotFoundException('Validation policy not found');
    }
    if (dto.projectId) {
      await this.projectsService.findOwned(dto.projectId, userId);
    }
    if (dto.endpointId) {
      const endpoint = await this.prisma.endpoint.findFirst({
        where: { id: dto.endpointId, project: { createdBy: userId } },
      });
      if (!endpoint) throw new NotFoundException('Endpoint not found');
    }
    const data = {
      projectId: dto.projectId,
      endpointId: dto.endpointId,
      name: dto.name,
      scope: dto.scope,
      rules: dto.rules as Prisma.InputJsonValue,
      isActive: dto.isActive ?? true,
    };
    return dto.id
      ? this.prisma.validationPolicy.update({ where: { id: dto.id }, data })
      : this.prisma.validationPolicy.create({ data });
  }

  async findByProject(userId: string, projectId: string) {
    await this.projectsService.findOwned(projectId, userId);
    return this.prisma.validationPolicy.findMany({
      where: { projectId },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async remove(userId: string, id: string) {
    const policy = await this.prisma.validationPolicy.findFirst({
      where: { id, OR: [{ project: { createdBy: userId } }, { endpoint: { project: { createdBy: userId } } }] },
    });
    if (!policy) throw new NotFoundException('Validation policy not found');
    return this.prisma.validationPolicy.delete({ where: { id } });
  }
}
