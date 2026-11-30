// How mock scenarios answer the dev server.

import type { QueryVariables } from '../../src/github/query.ts';
import type { ScenarioOption } from '../config.ts';

// How the mock answers: an HTTP status and body, optionally after a delay, or a dropped connection.
export type MockResponse =
  | { status: number; body: string; delayMs?: number; destroy?: false }
  | { destroy: true; delayMs?: number };

// What the client sends; tests may leave out the switches, which then count as on.
export type GraphqlVariables = Pick<QueryVariables, 'owner' | 'repo' | 'first' | 'after'> & Partial<QueryVariables>;

export interface ReportScenario extends ScenarioOption {
  respond: (now: number) => MockResponse;
}

export interface RefreshScenario extends ScenarioOption {
  respond: (variables: GraphqlVariables, now: number) => MockResponse;
}
