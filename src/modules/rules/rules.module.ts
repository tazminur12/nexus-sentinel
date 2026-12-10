import { Module } from '@nestjs/common';

import { RulesService } from './rules.service';

/** Evaluates the live ruleset. */
@Module({
  providers: [RulesService],
  exports: [RulesService],
})
export class RulesModule {}
