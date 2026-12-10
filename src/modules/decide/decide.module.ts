import { Module } from '@nestjs/common';

import { CompilerModule } from '../compiler/compiler.module';
import { FeaturesModule } from '../features/features.module';
import { LedgerModule } from '../ledger/ledger.module';
import { RulesModule } from '../rules/rules.module';
import { SequencerModule } from '../sequencer/sequencer.module';
import { SessionsModule } from '../sessions/sessions.module';
import { ValidationModule } from '../validation/validation.module';
import { DecideController } from './decide.controller';
import { DecideService } from './decide.service';

/**
 * `/decide` endpoint and the full decision pipeline.
 *
 * Imports capability modules only; no circular imports back into Decide.
 */
@Module({
  imports: [
    ValidationModule,
    SessionsModule,
    SequencerModule,
    CompilerModule,
    FeaturesModule,
    RulesModule,
    LedgerModule,
  ],
  controllers: [DecideController],
  providers: [DecideService],
  exports: [DecideService],
})
export class DecideModule {}
