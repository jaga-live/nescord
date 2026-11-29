import type {
  APIAutoModerationAction,
  APIAutoModerationRule,
  GatewayAutoModerationActionExecutionDispatchData,
} from 'discord-api-types/v10';
import type { CamelCased } from './util';

export type AutoModerationActionDto = CamelCased<APIAutoModerationAction>;
export type AutoModerationRuleDto = CamelCased<APIAutoModerationRule>;
export type AutoModerationActionExecutionDto =
  CamelCased<GatewayAutoModerationActionExecutionDispatchData>;
