import { Module } from '@nestjs/common';

import { StorageModule } from '../../infrastructure/storage/storage.module';
import { SessionsModule } from '../sessions/sessions.module';
import { SequencerService } from './sequencer.service';

/** Puts each night back in order and handles duplicates and stale seqs. */
@Module({
  imports: [StorageModule, SessionsModule],
  providers: [SequencerService],
  exports: [SequencerService],
})
export class SequencerModule {}
