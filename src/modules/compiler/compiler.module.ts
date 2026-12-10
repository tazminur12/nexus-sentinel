import { Module } from '@nestjs/common';

import { OpenAiModule } from '../../infrastructure/openai/openai.module';
import { CompilerService } from './compiler.service';
import { OpenAiRuleCompiler } from './openai/openai-rule-compiler';

/** Compiles spoken rules into the exact rule language. */
@Module({
  imports: [OpenAiModule],
  providers: [OpenAiRuleCompiler, CompilerService],
  exports: [CompilerService],
})
export class CompilerModule {}
