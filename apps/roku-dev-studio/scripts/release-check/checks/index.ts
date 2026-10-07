import type { CheckDef } from '../types';
import { GATES } from './gates';
import { APP_CHECKS } from './app-checks';

export const ALL_CHECKS: CheckDef[] = [...GATES, ...APP_CHECKS];
