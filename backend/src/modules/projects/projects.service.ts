import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  create(userId: string, dto: CreateProjectDto) {
    return this.prisma.project.create({
      data: {
        name: dto.name,
        description: dto.description,
        environment: dto.environment,
        baseUrl: dto.baseUrl,
        createdBy: userId,
      },
    });
  }

  findAll(userId: string) {
    return this.prisma.project.findMany({
      where: { createdBy: userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOwned(projectId: string, userId: string) {
    const project = await this.prisma.project.findFirst({ where: { id: projectId, createdBy: userId } });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    return project;
  }

  async update(projectId: string, userId: string, dto: UpdateProjectDto) {
    await this.findOwned(projectId, userId);
    return this.prisma.project.update({
      where: { id: projectId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.environment !== undefined ? { environment: dto.environment } : {}),
        ...(dto.baseUrl !== undefined ? { baseUrl: dto.baseUrl } : {}),
      },
    });
  }

  async remove(projectId: string, userId: string) {
    await this.findOwned(projectId, userId);
    await this.prisma.project.delete({ where: { id: projectId } });
    return { id: projectId, deleted: true };
  }
}
