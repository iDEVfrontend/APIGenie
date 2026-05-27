import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { ProjectsService } from '../projects/projects.service';
import { ParsedRequest } from '../testing/types/testing.types';
import { CurlParserService } from '../testing/scenario/curl-parser.service';
import { ScenarioBuilderService } from '../testing/scenario/scenario-builder.service';
import { CreateEndpointDto } from './dto/create-endpoint.dto';
import { UpdateEndpointDto } from './dto/update-endpoint.dto';

@Injectable()
export class EndpointsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectsService: ProjectsService,
    private readonly curlParser: CurlParserService,
    private readonly scenarioBuilder: ScenarioBuilderService,
  ) {}

  async create(userId: string, dto: CreateEndpointDto) {
    await this.projectsService.findOwned(dto.projectId, userId);
    const parsed = this.parseEndpointInput(dto);
    const scenarioModel = this.buildScenario(parsed);

    return this.prisma.endpoint.create({
      data: {
        projectId: dto.projectId,
        name: dto.name,
        method: parsed.method.toUpperCase(),
        url: parsed.url,
        curlRaw: dto.curlRaw,
        headers: (parsed.headers ?? {}) as Prisma.InputJsonValue,
        queryParams: (parsed.queryParams ?? {}) as Prisma.InputJsonValue,
        body: parsed.body === undefined ? undefined : (parsed.body as Prisma.InputJsonValue),
        authType: scenarioModel.authType,
        contentType: scenarioModel.contentType,
        scenarioModel: scenarioModel as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async update(endpointId: string, userId: string, dto: UpdateEndpointDto) {
    const existing = await this.findOwned(endpointId, userId);
    const hasRequestUpdate = Boolean(dto.curlRaw || dto.method || dto.url || dto.headers || dto.queryParams || dto.body !== undefined);
    const parsed = hasRequestUpdate
      ? this.parseEndpointInput({
          method: dto.method ?? existing.method,
          url: dto.url ?? existing.url,
          headers: dto.headers ?? (existing.headers as Record<string, string>),
          queryParams: dto.queryParams ?? (existing.queryParams as Record<string, string>),
          body: dto.body ?? (existing.body as unknown),
          curlRaw: dto.curlRaw,
        })
      : null;
    const scenarioModel = parsed ? this.buildScenario(parsed) : null;

    return this.prisma.endpoint.update({
      where: { id: endpointId },
      data: {
        name: dto.name,
        ...(parsed
          ? {
              method: parsed.method.toUpperCase(),
              url: parsed.url,
              curlRaw: dto.curlRaw ?? existing.curlRaw,
              headers: (parsed.headers ?? {}) as Prisma.InputJsonValue,
              queryParams: (parsed.queryParams ?? {}) as Prisma.InputJsonValue,
              body: parsed.body === undefined ? Prisma.JsonNull : (parsed.body as Prisma.InputJsonValue),
              authType: scenarioModel?.authType,
              contentType: scenarioModel?.contentType,
              scenarioModel: scenarioModel as unknown as Prisma.InputJsonValue,
            }
          : {}),
      },
    });
  }

  async remove(endpointId: string, userId: string) {
    await this.findOwned(endpointId, userId);
    await this.prisma.endpoint.delete({ where: { id: endpointId } });
    return { id: endpointId, deleted: true };
  }

  async findOwned(endpointId: string, userId: string) {
    const endpoint = await this.prisma.endpoint.findFirst({
      where: { id: endpointId, project: { createdBy: userId } },
      include: { project: true },
    });
    if (!endpoint) {
      throw new NotFoundException('Endpoint not found');
    }
    return endpoint;
  }

  async findByProject(projectId: string, userId: string) {
    await this.projectsService.findOwned(projectId, userId);
    return this.prisma.endpoint.findMany({ where: { projectId }, orderBy: { createdAt: 'desc' } });
  }

  private parseEndpointInput(dto: {
    curlRaw?: string;
    method?: string;
    url?: string;
    headers?: Record<string, string>;
    queryParams?: Record<string, string>;
    body?: unknown;
  }): ParsedRequest {
    const parsed = dto.curlRaw ? this.curlParser.parse(dto.curlRaw) : dto;
    if (!parsed.method || !parsed.url) {
      throw new BadRequestException('Endpoint requires either a valid cURL request or method and url');
    }
    return {
      method: parsed.method,
      url: parsed.url,
      headers: parsed.headers ?? {},
      queryParams: parsed.queryParams ?? {},
      body: parsed.body,
    };
  }

  private buildScenario(parsed: {
    method: string;
    url: string;
    headers?: Record<string, string>;
    queryParams?: Record<string, string>;
    body?: unknown;
  }) {
    return this.scenarioBuilder.build({
      method: parsed.method,
      url: parsed.url,
      headers: parsed.headers ?? {},
      queryParams: parsed.queryParams ?? {},
      body: parsed.body,
    });
  }
}
