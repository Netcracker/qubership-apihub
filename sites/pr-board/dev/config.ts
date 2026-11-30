export const DEV_GRAPHQL_PATH = '/__dev/graphql';
export const DEV_REST_PREFIX = '/__dev/rest';
export const DEV_STATE_PATH = '/__dev/state';

export interface ScenarioOption {
  id: string;
  label: string;
}

export interface DevState {
  live: boolean;
  report: string;
  refresh: string;
  reportScenarios: ScenarioOption[];
  refreshScenarios: ScenarioOption[];
}
