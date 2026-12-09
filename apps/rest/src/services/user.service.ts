import type {
  RESTGetAPICurrentUserResult,
  RESTGetAPIUserResult,
  RESTPatchAPICurrentUserResult,
  RESTPostAPICurrentUserCreateDMChannelResult,
} from 'discord-api-types/v10';
import type { RestRequest } from '../rest-client';
import { BaseService, route } from './base.service';
import type { MessageService, SendMessageBody } from './message.service';

export class UserService extends BaseService {
  constructor(
    request: RestRequest,
    private readonly messages: MessageService,
  ) {
    super(request);
  }

  get(userId: string) {
    return this.$get<RESTGetAPIUserResult>(route`/users/${userId}`);
  }

  /** The bot's own user. */
  getCurrent() {
    return this.$get<RESTGetAPICurrentUserResult>('/users/@me');
  }

  /** `avatar` and `banner` take a `data:image/png;base64,...` string, or `null` to clear. */
  updateCurrent(body: {
    username?: string;
    avatar?: string | null;
    banner?: string | null;
  }) {
    return this.$patch<RESTPatchAPICurrentUserResult>('/users/@me', body);
  }

  openDM(userId: string) {
    return this.$post<RESTPostAPICurrentUserCreateDMChannelResult>(
      '/users/@me/channels',
      { recipient_id: userId },
    );
  }

  /** Opens the DM channel, then sends. Fails with code 50007 when the user blocks DMs. */
  async sendDM(userId: string, body: SendMessageBody) {
    const channel = await this.openDM(userId);

    return this.messages.send(channel.id, body);
  }
}
