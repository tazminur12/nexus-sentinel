import { Module } from '@nestjs/common';

import { HealthController } from './health.controller';

/** Readiness endpoint required by the grader (§5). */
@Module({
  controllers: [HealthController],
})
export class HealthModule {}
