import { Module } from '@nestjs/common';
import { ClinicsModule } from '../clinics/clinics.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [ClinicsModule],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
