import { Module } from '@nestjs/common';

import { StorageModule } from '../../infrastructure/storage/storage.module';
import { LedgerService } from './ledger.service';

/** Balances, holds, freezes and analyst verdicts. */
@Module({
  imports: [StorageModule],
  providers: [LedgerService],
  exports: [LedgerService],
})
export class LedgerModule {}
