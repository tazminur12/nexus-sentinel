import { Module } from '@nestjs/common';

import { SessionStore } from './session.store';
import { StorageService } from './storage.service';

/** In-memory, session-isolated state. No database, no Redis. */
@Module({
  providers: [StorageService, SessionStore],
  exports: [StorageService, SessionStore],
})
export class StorageModule {}
