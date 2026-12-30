import type {
  RESTGetAPIApplicationCommandsResult,
  RESTGetAPIApplicationGuildCommandsResult,
  RESTPatchAPIApplicationGuildCommandResult,
  RESTPostAPIApplicationCommandsResult,
  RESTPostAPIApplicationGuildCommandsResult,
  RESTPutAPIApplicationCommandsResult,
  RESTPutAPIApplicationGuildCommandsResult,
} from 'discord-api-types/v10';
import { BaseService, route } from './base.service';

/** Raw slash command registration. `bot.syncCommands()` does this for you. */
export class ApplicationCommandService extends BaseService {
  listGlobal(applicationId: string) {
    return this.$get<RESTGetAPIApplicationCommandsResult>(
      route`/applications/${applicationId}/commands`,
    );
  }

  /** Replaces every global command. */
  bulkOverwriteGlobal(applicationId: string, commands: unknown[]) {
    return this.$put<RESTPutAPIApplicationCommandsResult>(
      route`/applications/${applicationId}/commands`,
      commands,
    );
  }

  createGlobal(applicationId: string, body: unknown) {
    return this.$post<RESTPostAPIApplicationCommandsResult>(
      route`/applications/${applicationId}/commands`,
      body,
    );
  }

  deleteGlobal(applicationId: string, commandId: string) {
    return this.$delete<null>(
      route`/applications/${applicationId}/commands/${commandId}`,
    );
  }

  listGuild(applicationId: string, guildId: string) {
    return this.$get<RESTGetAPIApplicationGuildCommandsResult>(
      route`/applications/${applicationId}/guilds/${guildId}/commands`,
    );
  }

  createGuild(applicationId: string, guildId: string, body: unknown) {
    return this.$post<RESTPostAPIApplicationGuildCommandsResult>(
      route`/applications/${applicationId}/guilds/${guildId}/commands`,
      body,
    );
  }

  updateGuild(
    applicationId: string,
    guildId: string,
    commandId: string,
    body: unknown,
  ) {
    return this.$patch<RESTPatchAPIApplicationGuildCommandResult>(
      route`/applications/${applicationId}/guilds/${guildId}/commands/${commandId}`,
      body,
    );
  }

  deleteGuild(applicationId: string, guildId: string, commandId: string) {
    return this.$delete<null>(
      route`/applications/${applicationId}/guilds/${guildId}/commands/${commandId}`,
    );
  }

  /** Replaces every command in one guild. */
  bulkOverwriteGuild(
    applicationId: string,
    guildId: string,
    commands: unknown[],
  ) {
    return this.$put<RESTPutAPIApplicationGuildCommandsResult>(
      route`/applications/${applicationId}/guilds/${guildId}/commands`,
      commands,
    );
  }
}
