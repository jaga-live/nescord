import {
  REST,
  type RawFile,
  type RESTOptions,
  type RouteLike,
} from '@discordjs/rest';
import { ApplicationCommandService } from './services/application-command.service';
import { BanService } from './services/ban.service';
import { ChannelService } from './services/channel.service';
import { EmojiService } from './services/emoji.service';
import { GuildService } from './services/guild.service';
import { InteractionService } from './services/interaction.service';
import { MemberService } from './services/member.service';
import { MessageService } from './services/message.service';
import { RoleService } from './services/role.service';
import { UserService } from './services/user.service';
import { WebhookService } from './services/webhook.service';

export type RequestMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface RequestOptions {
  body?: unknown;
  files?: RawFile[];
  reason?: string;
  query?: Record<string, string | number | boolean | undefined | null>;
}

export type RestRequest = <T = unknown>(
  method: RequestMethod,
  route: string,
  options?: RequestOptions,
) => Promise<T>;

export interface RestClientOptions {
  token: string;
  /** URL of a nescord REST proxy (`RestProxy`). Omit to call Discord directly. */
  proxyUrl?: string;
  /** The proxy's `secret`, sent with every request when `proxyUrl` is set. */
  proxySecret?: string;
  /**
   * Request timeout in ms. Default 15000, or 60000 through a proxy, which may
   * hold a request while it waits out a rate limit.
   */
  timeout?: number;
  /** Extra `@discordjs/rest` options. */
  discord?: Partial<RESTOptions>;
}

/**
 * Typed Discord REST client on top of `@discordjs/rest`, which queues requests
 * per rate-limit bucket and waits out 429s. Rate-limit state is per process, so
 * run several bot processes through one `RestProxy` to share it.
 */
export class RestClient {
  readonly discord: REST;

  readonly message: MessageService;
  readonly member: MemberService;
  readonly channel: ChannelService;
  readonly role: RoleService;
  readonly ban: BanService;
  readonly guild: GuildService;
  readonly user: UserService;
  readonly interaction: InteractionService;
  readonly emoji: EmojiService;
  readonly webhook: WebhookService;
  readonly applicationCommand: ApplicationCommandService;

  constructor(options: RestClientOptions) {
    const proxied = Boolean(options.proxyUrl);
    const config: Partial<RESTOptions> = {
      version: '10',
      timeout: options.timeout ?? (proxied ? 60_000 : 15_000),
      // The proxy retries against Discord itself; retrying here as well would
      // send a request that timed out or failed again, e.g. a message twice.
      ...(proxied && { retries: 0 }),
      ...options.discord,
    };

    if (options.proxyUrl) {
      config.api = `${options.proxyUrl.replace(/\/+$/, '')}/api`;

      if (options.proxySecret) {
        config.headers = {
          ...config.headers,
          'x-nescord-secret': options.proxySecret,
        };
      }
    }

    this.discord = new REST(config).setToken(options.token);

    const send = this.request;

    this.message = new MessageService(send);
    this.member = new MemberService(send);
    this.channel = new ChannelService(send);
    this.role = new RoleService(send);
    this.ban = new BanService(send);
    this.guild = new GuildService(send);
    this.user = new UserService(send, this.message);
    this.interaction = new InteractionService(send);
    this.emoji = new EmojiService(send);
    this.webhook = new WebhookService(send);
    this.applicationCommand = new ApplicationCommandService(send);
  }

  /** Calls any endpoint, e.g. `rest.request('GET', '/applications/@me')`. */
  readonly request: RestRequest = async <T>(
    method: RequestMethod,
    route: string,
    options: RequestOptions = {},
  ) => {
    const result = await this.discord.request({
      method: method as never,
      fullRoute: route as RouteLike,
      body: options.body,
      files: options.files,
      reason: options.reason,
      query: toSearchParams(options.query),
    });

    // @discordjs/rest returns an empty ArrayBuffer for 204 responses.
    return (result instanceof ArrayBuffer ? null : result) as T;
  };
}

function toSearchParams(
  query: RequestOptions['query'],
): URLSearchParams | undefined {
  if (!query) {
    return undefined;
  }

  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) {
      params.set(key, String(value));
    }
  }

  return params;
}
