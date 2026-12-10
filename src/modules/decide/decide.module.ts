import { Module } from '@nestjs/common';

import { DecideController } from './decide.controller';
import { DecideService } from './decide.service';

/** The `/decide` endpoint and the decision pipeline behind it. */
@Module({
  controllers: [DecideController],
  providers: [DecideService],
  exports: [DecideService],
})
export class DecideModule {}
