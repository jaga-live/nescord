import {
  defaultLogger,
  RestClient,
  RestProxy,
  type Logger,
} from '@nescord/rest';
import {
  EventType,
  Gateway,
  HttpForwarder,
  type EventName,
  type ForwarderOptions,
  type GatewayOptions,
  type GatewayPacket,
} from '@nescord/ws';
import { CACHE_EVENTS, syncCache } from './cache-sync';
import {
  createResourceStores,
  memory,
  RESOURCE_NAMES,
  type CacheOptions,
  type ResourceLimits,
  type StoreFactory,
} from './cache/resource-cache';
import {
  RedisBus,
  type CollectorBus,
  type InteractionRef,
} from './collectors/bus';
import type { RedisClientLike } from './cache/redis-store';
import {
  Collectors,
  type AwaitComponentOptions,
  type AwaitMessageOptions,
  type AwaitModalOptions,
  type CollectorAnswer,
  type InteractionWait,
} from './collectors/collectors';
import { parseDuration, type Duration } from './cache/duration';
import type { GuildMessageDto } from '@nescord/ws';
import type { CacheStore } from './cache/store';
import { Cooldowns } from './commands/cooldowns';
import type { Command } from './commands/define';
import { loadCommands } from './commands/loader';
import { CommandRegistry } from './commands/registry';
import { CommandRouter, type RouterOptions } from './commands/router';
import {
  parseSyncMode,
  syncCommands,
  type SyncMode,
  type SyncResult,
} from './commands/sync';
import { Dispatcher, type Handler } from './dispatcher';
import { EventServer } from './event-server';
import {
  answerLate,
  InteractionEndpoint,
  type InteractionCallback,
  type InteractionsOptions,
} from './interactions';
import { AuditLogs } from './resources/audit-logs';
import { Bans } from './resources/bans';
import { Channels } from './resources/channels';
import { Guilds } from './resources/guilds';
import { Members } from './resources/members';
import { Messages } from './resources/messages';
import { Roles } from './resources/roles';
import { Users } from './resources/users';
import { VoiceStates } from './resources/voice-states';

/**
 * - `all`: gateway, handlers and REST in one process (monolith).
 * - `gateway`: connects to Discord and forwards events to workers.
 * - `worker`: receives events and runs handlers. Run as many replicas as you need.
 * - `rest`: REST proxy that owns the rate limits for every worker.
 */
export type BotRole = 'all' | 'gateway' | 'worker' | 'rest';

const ROLES: readonly BotRole[] = ['all', 'gateway', 'worker', 'rest'];

export interface SplitOptions {
  /**
   * Where the gateway sends events, e.g. `http://workers:3000/events`: one
   * worker, or the load balancer or service in front of your worker replicas.
   */
  workerUrl?: string;
  /** Port the worker listens on for events. Default 3000. */
  workerPort?: number;
  /**
   * Shared secret for the calls between your own services (gateway → worker,
   * worker → REST proxy). Required for the `gateway`, `worker` and `rest`
   * roles. Defaults to the `NESCORD_SECRET` env variable.
   */
  secret?: string;
  /** REST proxy URL used for Discord calls. Omit to call Discord directly. */
  restUrl?: string;
  /** Port the REST proxy listens on. Default 8080. */
  restPort?: number;
  /** Batch size, concurrency, retries and buffer size of the gateway → worker forwarder. */
  forwarder?: Omit<ForwarderOptions, 'url' | 'secret' | 'logger'>;
}

export interface CommandsOptions extends RouterOptions {
  /** Absolute folder (or folders) to load commands from, e.g. `path.join(__dirname, 'commands')`. */
  path?: string | string[];
  /** Commands passed directly, as well as or instead of `path`. */
  list?: Command[];
  /**
   * Registers slash commands with Discord on start. The `NESCORD_COMMANDS_SYNC`
   * env variable overrides it. Default `off`. Only the process that runs shard 0
   * syncs, so replicas never register twice.
   */
  sync?: SyncMode;
  /**
   * Where cooldowns are counted. Defaults to `cache.store` (keys under
   * `command`), else memory. Workers need a shared store when any command has
   * a cooldown, so every replica sees the same count.
   */
  store?: CacheStore | StoreFactory;
}

export interface CollectorsOptions {
  /**
   * A connected `redis` or `ioredis` client. Required on workers: it lets the
   * replica that waits for a click or message receive it, whichever replica
   * Discord's event reached. Not needed for the `all` role.
   */
  client?: RedisClientLike;
  /** Key prefix for the message-wait hash and replica channels. Give each bot its own when several share one Redis. Default `nescord:`. */
  prefix?: string;
  /**
   * What a click or submit gets when its wait already ended (or its replica
   * restarted): a message, a function returning one, or `null` for silence.
   * Default: an ephemeral "This has expired. Run the command again."
   */
  expired?: CollectorAnswer;
  /**
   * What a click or submit gets when the wait's `userId` or `filter` turns it
   * down; the wait goes on. Default: an ephemeral "This isn't for you."
   */
  denied?: CollectorAnswer;
  /**
   * How long a stopping worker keeps its open waits, after it stops taking
   * events: clicks still reach it through Redis. Waits left after it end with
   * `null`. Default `'20s'`, inside Kubernetes' 30 s grace period. `0` ends
   * them at once.
   */
  drain?: Duration;
}

export interface BotOptions {
  /** Your bot token from the Discord developer portal. Keep it in an env variable. */
  token: string;
  /** Defaults to the `NESCORD_ROLE` env variable, else `all`. */
  role?: BotRole;
  /**
   * Gateway intents, as a bitfield or a list of `GatewayIntentBits`. Defaults
   * to `DEFAULT_INTENTS` (includes the privileged Server Members and Message
   * Content intents).
   */
  intents?: number | number[];
  /**
   * Only forward these events. Defaults to every event. The events that keep
   * your cached resources fresh (`CACHE_EVENTS`) are always forwarded, and
   * commands add `interactionCreate` and `messageCreate`.
   */
  events?: EventType[];
  /** Sharding and presence. */
  gateway?: Pick<
    GatewayOptions,
    'shardCount' | 'shardIds' | 'shardsPerWorker' | 'presence'
  >;
  /** Addresses, ports and the shared secret for the split roles. */
  split?: SplitOptions;
  /**
   * Which resources are cached, where, and for how long. Defaults to guilds,
   * channels, roles and members in memory.
   */
  cache?: CacheOptions;
  /** Slash and text commands. */
  commands?: CommandsOptions;
  /**
   * Receive interactions over HTTP: set your portal's Interactions Endpoint
   * URL to this bot. Served by the `all` role (on `interactions.port`) and by
   * workers (next to `/events`). Discord then stops sending them over the
   * gateway, and they reach the same handlers and commands.
   */
  interactions?: InteractionsOptions;
  /** `awaitComponent`, `awaitModal` and `awaitMessage`: split-mode settings. */
  collectors?: CollectorsOptions;
  /** Defaults to JSON lines on stdout and stderr. */
  logger?: Logger;
}

/**
 * A Discord bot. Create it with `createBot()`, register handlers with `on()`,
 * then `start()`. The same code runs in every role.
 */
export class Bot {
  /** Which part this process runs. */
  readonly role: BotRole;
  /** Typed Discord REST client, plus `rest.request()` for any endpoint. Not cached. */
  readonly rest: RestClient;
  /** Cached guilds. */
  readonly guilds: Guilds;
  /** Cached channels. */
  readonly channels: Channels;
  /** Cached role lists, one per guild. */
  readonly roles: Roles;
  /** Cached guild members. */
  readonly members: Members;
  /** Cached users (off by default). */
  readonly users: Users;
  /** Cached messages (off by default); also sends, edits and deletes them. */
  readonly messages: Messages;
  /** Cached audit log entries (off by default). */
  readonly auditLogs: AuditLogs;
  /** Cached bans (off by default). */
  readonly bans: Bans;
  /** Cached voice states (off by default). */
  readonly voiceStates: VoiceStates;
  /** Loaded commands; set during `start()` on roles that run or sync them. */
  commands?: CommandRegistry;

  private readonly logger: Logger;
  private readonly secret?: string;
  private readonly dispatcher: Dispatcher;
  private readonly collectors: Collectors;
  private readonly stops: Array<() => Promise<void>> = [];
  private interactionEndpoint?: InteractionEndpoint;

  constructor(private readonly options: BotOptions) {
    if (!options.token) {
      throw new Error(
        'createBot needs a token: set DISCORD_BOT_TOKEN (or pass token)',
      );
    }

    this.role = resolveRole(options.role ?? process.env.NESCORD_ROLE);
    this.logger = options.logger ?? defaultLogger;
    this.secret = options.split?.secret || process.env.NESCORD_SECRET;
    this.rest = new RestClient({
      token: options.token,
      proxyUrl: options.split?.restUrl,
      proxySecret: this.secret,
    });

    const stores = createResourceStores(options.cache);

    this.guilds = new Guilds(this.rest, stores.guild);
    this.channels = new Channels(this.rest, stores.channel);
    this.roles = new Roles(this.rest, stores.role);
    this.members = new Members(this.rest, stores.member);
    this.users = new Users(this.rest, stores.user);
    this.messages = new Messages(this.rest, stores.message);
    this.auditLogs = new AuditLogs(this.rest, stores.auditLog);
    this.bans = new Bans(this.rest, stores.ban);
    this.voiceStates = new VoiceStates(this.rest, stores.voiceState);

    this.dispatcher = new Dispatcher(
      (type, data) => syncCache(this, type, data),
      this.logger,
    );

    const { client, prefix, expired, denied } = options.collectors ?? {};
    const bus: CollectorBus | undefined = client
      ? new RedisBus(client, prefix ?? 'nescord:', this.logger)
      : undefined;

    this.collectors = new Collectors({
      respond: (interaction, body) => this.respond(interaction, body),
      answerHere: (interaction, body) => this.respondHere(interaction, body),
      holds: (id) => this.interactionEndpoint?.holds(id) ?? false,
      logger: this.logger,
      shared: this.role === 'worker',
      bus,
      expired,
      denied,
    });
  }

  /**
   * Waits for a click on a button or select menu. Put `wait.customId(name)`
   * on the components you send; the click resolves the wait with
   * `data.customId` set to `name` (answer it with `respond`, e.g. type 7 to
   * update the message), or `null` when `timeout` (default 60 s) passes. The
   * code after `await` runs once, on the replica that waits. Clicks after
   * that, or after a restart, get the `collectors.expired` answer.
   * @example
   * const wait = bot.awaitComponent({ userId });
   * // send a button with custom_id: wait.customId('yes')
   * const click = await wait;
   */
  awaitComponent(options?: AwaitComponentOptions): InteractionWait {
    this.requireEvent(EventType.InteractionCreate);

    return this.collectors.awaitComponent(options);
  }

  /** Waits for the submit of a modal shown with `custom_id: wait.customId(name)`; `null` on timeout. */
  awaitModal(options?: AwaitModalOptions): InteractionWait {
    this.requireEvent(EventType.InteractionCreate);

    return this.collectors.awaitModal(options);
  }

  /**
   * Waits for the next message in a channel (from `userId` when given; bots
   * never count); `null` on timeout. With the `messageCreate` event filtered
   * out in `events`, it throws.
   * @example const answer = await bot.awaitMessage({ channelId, userId });
   */
  awaitMessage(options: AwaitMessageOptions): Promise<GuildMessageDto | null> {
    this.requireEvent(EventType.MessageCreate);

    return this.collectors.awaitMessage(options);
  }

  /**
   * Runs `handler` for every `event`. The cache is updated before handlers
   * run. Handlers can overlap; errors are logged and never crash the bot.
   * @example bot.on('messageCreate', (message) => console.log(message.content));
   */
  on<E extends EventName>(event: E, handler: Handler<E>): this {
    this.dispatcher.on(event, handler);

    return this;
  }

  /** Removes a handler added with `on()`. */
  off<E extends EventName>(event: E, handler: Handler<E>): this {
    this.dispatcher.off(event, handler);

    return this;
  }

  /**
   * Starts this process's role: connects to Discord (`all`, `gateway`),
   * listens for events (`worker`) or runs the REST proxy (`rest`). Rejects
   * when Discord refuses the token or intents.
   */
  async start(): Promise<void> {
    const { split = {} } = this.options;

    if (this.role !== 'all' && !this.secret) {
      throw new Error(
        `The ${this.role} role needs split.secret (or NESCORD_SECRET): the same long random value on every service`,
      );
    }

    if (this.role === 'worker') {
      const local = RESOURCE_NAMES.filter(
        (name) => this.resource(name).store?.local,
      );

      if (local.length) {
        throw new Error(
          `The worker role needs a shared cache: set cache.store to redis({ client }) or mongo({ db }). ` +
            `In memory, each worker would keep its own copy (${local.join(', ')}).`,
        );
      }
    }

    this.logger.info('starting', { role: this.role });

    if (
      this.options.interactions &&
      (this.role === 'all' || this.role === 'worker')
    ) {
      this.interactionEndpoint = new InteractionEndpoint(
        this.options.interactions,
        (packet) => this.dispatcher.push(packet),
        this.logger,
      );
    }

    await this.startCollectors();
    await this.startCommands();

    if (this.role === 'all') {
      this.stops.push(() => this.dispatcher.idle());

      if (this.interactionEndpoint) {
        const server = new EventServer(
          {
            port: this.options.interactions?.port ?? 3000,
            events: false,
            interactions: this.interactionEndpoint,
          },
          this.dispatcher,
          this.logger,
        );

        await server.listen();
        this.stops.push(() => server.close());
      }

      await this.connectGateway((packet) => this.dispatcher.push(packet));
    }

    if (this.role === 'gateway') {
      if (!split.workerUrl) {
        throw new Error('The gateway role needs split.workerUrl');
      }

      const forwarder = new HttpForwarder({
        ...split.forwarder,
        url: split.workerUrl,
        secret: this.secret,
        logger: this.logger,
      });

      this.stops.push(() => forwarder.flush());
      await this.connectGateway((packet) => forwarder.push(packet));
    }

    if (this.role === 'worker') {
      const server = new EventServer(
        {
          port: split.workerPort,
          secret: this.secret,
          interactions: this.interactionEndpoint,
        },
        this.dispatcher,
        this.logger,
      );

      await server.listen();
      // Run in reverse: stop taking events, let waits finish (clicks still
      // arrive through Redis), end the rest, then let handlers finish.
      this.stops.push(
        () => this.dispatcher.idle(),
        () => this.collectors.close(),
        () =>
          this.collectors.drain(
            parseDuration(this.options.collectors?.drain ?? '20s'),
          ),
        () => server.close(),
      );
    }

    if (this.role === 'rest') {
      const proxy = new RestProxy({
        port: split.restPort,
        token: this.options.token,
        secret: this.secret,
        logger: this.logger,
      });

      await proxy.listen();
      this.stops.push(() => proxy.close());
    }

    // Last, so it runs first on stop: waiting handlers finish before the drain.
    if (this.role === 'all') {
      this.stops.push(() => this.collectors.close());
    }
  }

  /**
   * Sends the first response to an interaction: back through the HTTP
   * request when it came over the interactions endpoint (on whichever
   * replica holds it), else through Discord's callback API. When nescord had
   * already acknowledged it (an HTTP interaction past `deferAfter`), a
   * message edits the "thinking" response or becomes a follow-up, and an
   * update (type 7) edits the clicked message; it then resolves `'deferred'`.
   * Commands call this for you through `ctx.reply`.
   * @example await bot.respond(interaction, { type: 4, data: { content: 'Hi' } });
   */
  async respond(
    interaction: InteractionRef,
    body: InteractionCallback,
  ): Promise<'sent' | 'deferred'> {
    if (await this.collectors.relay(interaction, body)) {
      return 'sent';
    }

    return this.respondHere(interaction, body);
  }

  private async respondHere(
    interaction: InteractionRef,
    body: InteractionCallback,
  ): Promise<'sent' | 'deferred'> {
    const how = this.interactionEndpoint?.answer(interaction.id, body);

    if (how === 'http') {
      return 'sent';
    }

    if (how) {
      await answerLate(this.rest, interaction, how.acknowledged, body);

      return 'deferred';
    }

    await this.rest.interaction.createResponse(
      interaction.id,
      interaction.token,
      body,
    );

    return 'sent';
  }

  /**
   * Makes Discord's slash commands match the loaded ones: `'global'` or
   * `'guild:<id>[,<id>]'`. `start()` calls this when sync is on; call it
   * yourself from a deploy script if you prefer. Throws on an unknown mode.
   */
  async syncCommands(mode?: SyncMode | (string & {})): Promise<SyncResult[]> {
    const target = parseSyncMode(
      mode ?? process.env.NESCORD_COMMANDS_SYNC ?? this.options.commands?.sync,
    );

    this.commands ??= await this.loadCommands();

    return syncCommands(this, this.commands, target, this.logger);
  }

  private async startCollectors(): Promise<void> {
    if (this.role !== 'all' && this.role !== 'worker') {
      return;
    }

    if (this.role === 'worker' && !this.options.collectors?.client) {
      this.logger.warn(
        'awaitComponent, awaitModal and awaitMessage are off on this worker: set collectors.client to a connected redis client to use them',
      );
    }

    await this.collectors.start();
    this.on('interactionCreate', this.collectors.onInteraction);
    this.on('messageCreate', this.collectors.onMessage);
  }

  private requireEvent(type: EventType): void {
    const { events, commands, interactions } = this.options;
    const forwarded =
      !events ||
      events.includes(type) ||
      commands ||
      (type === EventType.InteractionCreate && interactions);

    if (!forwarded) {
      throw new Error(
        `Waiting for this needs the ${type} event: add EventType.${type[0].toUpperCase()}${type.slice(1)} to events`,
      );
    }
  }

  private async startCommands(): Promise<void> {
    const options = this.options.commands;

    if (!options) {
      return;
    }

    const target = parseSyncMode(
      process.env.NESCORD_COMMANDS_SYNC ?? options.sync,
    );
    const runs = this.role === 'all' || this.role === 'worker';
    const shardIds = this.options.gateway?.shardIds;
    const syncs =
      target.scope !== 'off' &&
      (this.role === 'all' || this.role === 'gateway') &&
      (!shardIds || shardIds.includes(0));

    if (target.scope !== 'off' && !syncs && this.role !== 'worker') {
      this.logger.info('command sync skipped here', {
        role: this.role,
        reason: 'only the process running shard 0 syncs',
      });
    }

    if (!runs && !syncs) {
      return;
    }

    this.commands = await this.loadCommands();
    this.logger.info('commands loaded', { count: this.commands.size });

    if (runs) {
      const cooled = this.commands
        .allLeaves()
        .some((leaf) => leaf.cooldowns.length);
      const store = cooled ? this.commandStore() : undefined;

      if (store?.local && this.role === 'worker') {
        throw new Error(
          'Commands with a cooldown need a shared store on workers: set cache.store or commands.store to redis({ client }) or mongo({ db })',
        );
      }

      // Several `all` processes (one per shard range) only agree on windows
      // tied to a server or channel: those always reach the same shard.
      const spansShards = this.commands
        .allLeaves()
        .some((leaf) =>
          leaf.cooldowns.some(
            (w) => !w.per.includes('guild') && !w.per.includes('channel'),
          ),
        );

      if (store?.local && this.options.gateway?.shardIds && spansShards) {
        this.logger.warn(
          'cooldowns per user or global are counted per process here; use a shared commands.store when you run several processes',
        );
      }

      const router = new CommandRouter(
        this,
        this.commands,
        this.logger,
        options,
        store && new Cooldowns(store),
      );

      this.on('interactionCreate', router.onInteraction);
      this.on('messageCreate', router.onMessage);
    }

    if (syncs) {
      await syncCommands(this, this.commands, target, this.logger).catch(
        (err) => this.logger.error('slash command sync failed', { err }),
      );
    }
  }

  private commandStore(): CacheStore {
    const { store } = this.options.commands ?? {};

    if (store && typeof store === 'object') {
      return store;
    }

    // Factories are typed for cache resources; commands get their own name.
    const factory = (store ?? this.options.cache?.store ?? memory()) as (
      name: string,
      limits: ResourceLimits,
    ) => CacheStore;
    const created = factory('command', { ttl: 0, max: 100_000 });

    this.stops.push(() => created.close());

    return created;
  }

  private async loadCommands(): Promise<CommandRegistry> {
    const { path, list = [] } = this.options.commands ?? {};
    const loaded: Command[] = [...list];

    for (const dir of [path ?? []].flat()) {
      loaded.push(...(await loadCommands(dir)));
    }

    return new CommandRegistry(loaded);
  }

  /** Stops in reverse start order, letting queued events finish first. */
  async stop(): Promise<void> {
    for (const stop of this.stops.splice(0).reverse()) {
      await stop();
    }

    for (const name of RESOURCE_NAMES) {
      await this.resource(name).store?.close();
    }
  }

  private async connectGateway(
    onPacket: (packet: GatewayPacket) => void,
  ): Promise<void> {
    const gateway = new Gateway(
      {
        ...this.options.gateway,
        token: this.options.token,
        intents: this.options.intents,
        events: this.gatewayEvents(),
        logger: this.logger,
      },
      onPacket,
    );

    this.stops.push(() => gateway.destroy());
    await gateway.connect();
  }

  private gatewayEvents(): EventType[] | undefined {
    const { events, commands } = this.options;

    if (!events) {
      return undefined;
    }

    const extra = commands
      ? [EventType.InteractionCreate, EventType.MessageCreate]
      : [];
    const cached = RESOURCE_NAMES.filter((name) => this.resource(name).store);

    return [
      ...new Set([
        ...events,
        ...cached.flatMap((name) => CACHE_EVENTS[name]),
        ...extra,
      ]),
    ];
  }

  private resource(name: (typeof RESOURCE_NAMES)[number]) {
    return {
      guild: this.guilds,
      channel: this.channels,
      role: this.roles,
      member: this.members,
      user: this.users,
      message: this.messages,
      auditLog: this.auditLogs,
      ban: this.bans,
      voiceState: this.voiceStates,
    }[name];
  }
}

export function createBot(options: BotOptions): Bot {
  return new Bot(options);
}

function resolveRole(value: string | undefined): BotRole {
  if (!value) {
    return 'all';
  }

  if ((ROLES as readonly string[]).includes(value)) {
    return value as BotRole;
  }

  throw new Error(`Unknown role "${value}". Use one of: ${ROLES.join(', ')}`);
}
