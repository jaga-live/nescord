import { camelize } from './util';

export interface AutoModerationActionDto {
  /** 1 block message, 2 send alert, 3 timeout, 4 block member interaction. */
  type: number;
  metadata: {
    channelId?: string;
    durationSeconds?: number;
    customMessage?: string;
  };
}

const action = (a: any): AutoModerationActionDto => ({
  type: a.type,
  metadata: camelize(a.metadata ?? {}),
});

export class AutoModerationRuleDto {
  id: string;
  guildId: string;
  name: string;
  creatorId: string;
  eventType: number;
  /** 1 keyword, 3 spam, 4 keyword preset, 5 mention spam, 6 member profile. */
  triggerType: number;
  triggerMetadata: {
    keywordFilter?: string[];
    regexPatterns?: string[];
    presets?: number[];
    allowList?: string[];
    mentionTotalLimit?: number;
    mentionRaidProtectionEnabled?: boolean;
  };
  actions: AutoModerationActionDto[];
  enabled: boolean;
  exemptRoles: string[];
  exemptChannels: string[];

  constructor(r: any) {
    this.id = r.id;
    this.guildId = r.guild_id;
    this.name = r.name;
    this.creatorId = r.creator_id;
    this.eventType = r.event_type;
    this.triggerType = r.trigger_type;
    this.triggerMetadata = camelize(r.trigger_metadata ?? {});
    this.actions = (r.actions ?? []).map(action);
    this.enabled = !!r.enabled;
    this.exemptRoles = r.exempt_roles ?? [];
    this.exemptChannels = r.exempt_channels ?? [];
  }
}

export class AutoModerationActionExecutionDto {
  guildId: string;
  ruleId: string;
  ruleTriggerType: number;
  action: AutoModerationActionDto;
  userId: string;
  channelId: string | null;
  /** `null` when the message was blocked. */
  messageId: string | null;
  alertSystemMessageId: string | null;
  /** Empty without the Message Content intent. */
  content: string;
  matchedKeyword: string | null;
  matchedContent: string | null;

  constructor(e: any) {
    this.guildId = e.guild_id;
    this.ruleId = e.rule_id;
    this.ruleTriggerType = e.rule_trigger_type;
    this.action = action(e.action ?? {});
    this.userId = e.user_id;
    this.channelId = e.channel_id ?? null;
    this.messageId = e.message_id ?? null;
    this.alertSystemMessageId = e.alert_system_message_id ?? null;
    this.content = e.content ?? '';
    this.matchedKeyword = e.matched_keyword ?? null;
    this.matchedContent = e.matched_content ?? null;
  }
}
