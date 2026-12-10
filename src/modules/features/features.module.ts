import { Module } from '@nestjs/common';

import { FeaturesService } from './features.service';

/** Computes the `f.<name>` features of the keyword table. */
@Module({
  providers: [FeaturesService],
  exports: [FeaturesService],
})
export class FeaturesModule {}
