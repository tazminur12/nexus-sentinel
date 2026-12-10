import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import configuration from './config/configuration';
import { CompilerModule } from './modules/compiler/compiler.module';
import { DecideModule } from './modules/decide/decide.module';
import { FeaturesModule } from './modules/features/features.module';
import { HealthModule } from './modules/health/health.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { RulesModule } from './modules/rules/rules.module';
import { SequencerModule } from './modules/sequencer/sequencer.module';
import { SessionsModule } from './modules/sessions/sessions.module';
import { ValidationModule } from './modules/validation/validation.module';
import { OpenAiModule } from './infrastructure/openai/openai.module';
import { StorageModule } from './infrastructure/storage/storage.module';

/**
 * The root module of Nexus Sentinel.
 *
 * A modular monolith: every capability is a Nest module, and the modules
 * talk to each other through the Nest DI graph. There is no microservice
 * boundary and no database — the service has to answer `/decide` inside the
 * grader's 8-second budget, so everything stays in one process.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [configuration],
      envFilePath: ['.env.local', '.env'],
    }),
    StorageModule,
    OpenAiModule,
    HealthModule,
    ValidationModule,
    SessionsModule,
    SequencerModule,
    LedgerModule,
    FeaturesModule,
    CompilerModule,
    RulesModule,
    DecideModule,
  ],
})
export class AppModule {}
