import { Module } from '@nestjs/common';

import { OpenAiService } from './openai.service';

/** Infrastructure for AI-assisted rule compilation. */
@Module({
  providers: [OpenAiService],
  exports: [OpenAiService],
})
export class OpenAiModule {}
