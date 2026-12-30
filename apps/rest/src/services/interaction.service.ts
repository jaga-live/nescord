import type {
  RESTGetAPIWebhookWithTokenMessageResult,
  RESTPatchAPIWebhookWithTokenMessageResult,
  RESTPostAPIWebhookWithTokenWaitResult,
} from 'discord-api-types/v10';
import { BaseService, route } from './base.service';

/** Raw interaction calls. Command handlers use `ctx.reply` instead. */
export class InteractionService extends BaseService {
  /** Must be sent within 3 seconds of the interaction. */
  createResponse(interactionId: string, token: string, body: unknown) {
    return this.$post<null>(
      route`/interactions/${interactionId}/${token}/callback`,
      body,
    );
  }

  getOriginalResponse(applicationId: string, token: string) {
    return this.$get<RESTGetAPIWebhookWithTokenMessageResult>(
      route`/webhooks/${applicationId}/${token}/messages/@original`,
    );
  }

  editOriginalResponse(applicationId: string, token: string, body: unknown) {
    return this.$patch<RESTPatchAPIWebhookWithTokenMessageResult>(
      route`/webhooks/${applicationId}/${token}/messages/@original`,
      body,
    );
  }

  deleteOriginalResponse(applicationId: string, token: string) {
    return this.$delete<null>(
      route`/webhooks/${applicationId}/${token}/messages/@original`,
    );
  }

  /** Follow-ups work for 15 minutes after the interaction. */
  sendFollowup(applicationId: string, token: string, body: unknown) {
    return this.$post<RESTPostAPIWebhookWithTokenWaitResult>(
      route`/webhooks/${applicationId}/${token}`,
      body,
    );
  }

  editFollowup(
    applicationId: string,
    token: string,
    messageId: string,
    body: unknown,
  ) {
    return this.$patch<RESTPatchAPIWebhookWithTokenMessageResult>(
      route`/webhooks/${applicationId}/${token}/messages/${messageId}`,
      body,
    );
  }

  deleteFollowup(applicationId: string, token: string, messageId: string) {
    return this.$delete<null>(
      route`/webhooks/${applicationId}/${token}/messages/${messageId}`,
    );
  }
}
