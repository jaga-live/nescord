import type {
  RESTGetAPIChannelWebhooksResult,
  RESTGetAPIGuildWebhooksResult,
  RESTGetAPIWebhookResult,
  RESTPostAPIChannelWebhookResult,
} from 'discord-api-types/v10';
import { BaseService, route } from './base.service';

export class WebhookService extends BaseService {
  listForChannel(channelId: string) {
    return this.$get<RESTGetAPIChannelWebhooksResult>(
      route`/channels/${channelId}/webhooks`,
    );
  }

  listForGuild(guildId: string) {
    return this.$get<RESTGetAPIGuildWebhooksResult>(
      route`/guilds/${guildId}/webhooks`,
    );
  }

  get(webhookId: string) {
    return this.$get<RESTGetAPIWebhookResult>(route`/webhooks/${webhookId}`);
  }

  create(
    channelId: string,
    body: { name: string; avatar?: string | null },
    reason?: string,
  ) {
    return this.$post<RESTPostAPIChannelWebhookResult>(
      route`/channels/${channelId}/webhooks`,
      body,
      { reason },
    );
  }

  delete(webhookId: string, reason?: string) {
    return this.$delete<null>(route`/webhooks/${webhookId}`, { reason });
  }
}
