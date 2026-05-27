import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthModule } from '../auth/auth.module';
import { PayloadLibrariesController } from './payload-libraries.controller';
import { PayloadLibrariesService } from './payload-libraries.service';

@Module({
  imports: [AuthModule],
  controllers: [PayloadLibrariesController],
  providers: [PayloadLibrariesService, JwtAuthGuard],
})
export class PayloadLibrariesModule {}
