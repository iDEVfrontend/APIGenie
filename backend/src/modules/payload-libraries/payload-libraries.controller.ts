import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { UpsertPayloadLibraryDto } from './dto/upsert-payload-library.dto';
import { PayloadLibrariesService } from './payload-libraries.service';

@Controller('payload-libraries')
@UseGuards(JwtAuthGuard)
export class PayloadLibrariesController {
  constructor(private readonly service: PayloadLibrariesService) {}

  @Post()
  upsert(@Body() dto: UpsertPayloadLibraryDto) {
    return this.service.upsert(dto);
  }

  @Get()
  findAll(@Query('category') category?: string) {
    return this.service.findAll(category);
  }

  @Get('versions')
  versions(@Query('category') category: string) {
    return this.service.versions(category);
  }
}
