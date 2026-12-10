import { Module } from '@nestjs/common';

import { ValidationService } from './validation.service';

/** Validates incoming events against the request schema (§7) and §8.4. */
@Module({
  providers: [ValidationService],
  exports: [ValidationService],
})
export class ValidationModule {}
