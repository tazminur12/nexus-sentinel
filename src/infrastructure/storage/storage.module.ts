import { Module } from '@nestjs/common';

import { StorageService } from './storage.service';

/** In-memory, session-isolated state. No database, no Redis. */
@Module({
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
