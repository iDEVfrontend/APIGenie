import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RequestUser } from '../../common/types/request-user.type';
import { CreateEndpointDto } from './dto/create-endpoint.dto';
import { UpdateEndpointDto } from './dto/update-endpoint.dto';
import { EndpointsService } from './endpoints.service';

@Controller('endpoints')
@UseGuards(JwtAuthGuard)
export class EndpointsController {
  constructor(private readonly endpointsService: EndpointsService) {}

  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateEndpointDto) {
    return this.endpointsService.create(user.sub, dto);
  }

  @Get()
  findByProject(@CurrentUser() user: RequestUser, @Query('projectId') projectId: string) {
    return this.endpointsService.findByProject(projectId, user.sub);
  }

  @Get(':id')
  findOne(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.endpointsService.findOwned(id, user.sub);
  }

  @Patch(':id')
  update(@CurrentUser() user: RequestUser, @Param('id') id: string, @Body() dto: UpdateEndpointDto) {
    return this.endpointsService.update(id, user.sub, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.endpointsService.remove(id, user.sub);
  }
}
