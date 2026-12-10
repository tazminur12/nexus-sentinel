import { BUILTIN_FACT_NAMES } from './builtins';
import { FEATURE_REGISTRY } from './registry/feature-registry';
import { FEATURE_KEYWORDS } from '../compiler/knowledge/keywords';

/**
 * Coverage matrix: every official keyword → registry entry.
 * Used by tests to prove Phase 06 implements the full RL §2 table.
 */

export interface CoverageRow {
  keyword: string;
  kind: 'builtin' | 'feature';
  implemented: boolean;
}

export function buildFeatureCoverageMatrix(): CoverageRow[] {
  const featureKeywords = new Set(FEATURE_REGISTRY.map((row) => row.keyword));
  const rows: CoverageRow[] = [];

  for (const keyword of BUILTIN_FACT_NAMES) {
    rows.push({ keyword, kind: 'builtin', implemented: true });
  }

  for (const entry of FEATURE_KEYWORDS) {
    rows.push({
      keyword: entry.keyword,
      kind: 'feature',
      implemented: featureKeywords.has(entry.keyword),
    });
  }

  return rows;
}

export function unimplementedOfficialFeatures(): string[] {
  return buildFeatureCoverageMatrix()
    .filter((row) => row.kind === 'feature' && !row.implemented)
    .map((row) => row.keyword);
}
