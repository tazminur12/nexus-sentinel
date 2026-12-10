import { Module } from '@nestjs/common';

import { OpenAiModule } from '../../infrastructure/openai/openai.module';
import { CompilerService } from './compiler.service';

/** Compiles spoken rules into the exact rule language. */
@Module({
  imports: [OpenAiModule],
  providers: [CompilerService],
  exports: [CompilerService],
})
export class CompilerModule {}
