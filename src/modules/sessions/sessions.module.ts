import { Module } from '@nestjs/common';

import { StorageModule } from '../../infrastructure/storage/storage.module';
import { SessionsService } from './sessions.service';

/** Night lifecycle: start, end and isolation. */
@Module({
  imports: [StorageModule],
  providers: [SessionsService],
  exports: [SessionsService],
})
export class SessionsModule {}
