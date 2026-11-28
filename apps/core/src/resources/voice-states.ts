import { VoiceStateDto } from '@nescord/ws';
import { Resource, type FetchOptions } from './resource';

const key = (guildId: string, userId: string) => `${guildId}:${userId}`;

/**
 * Voice states, keyed by guild and user. Off by default; turn it on with
 * `cache.resources.voiceState`. Seeded by `guildCreate`, kept fresh by
 * `voiceStateUpdate`. The member is cached in `bot.members`, not here.
 */
export class VoiceStates extends Resource<VoiceStateDto> {
  /** Cache first, then Discord. `null` when the user is not in a voice channel. */
  get(guildId: string, userId: string, options?: FetchOptions) {
    return this.cached(
      key(guildId, userId),
      async () =>
        withoutMember(
          new VoiceStateDto({
            ...(await this.rest.guild.getVoiceState(guildId, userId)),
            guild_id: guildId,
          }),
        ),
      options,
    );
  }

  /** Writes a voice state into the cache, or removes it when `channelId` is `null` (they left). */
  remember(state: VoiceStateDto) {
    return state.channelId
      ? this.put(key(state.guildId, state.userId), withoutMember(state))
      : this.forget(state.guildId, state.userId).then(() => state);
  }

  /** Removes a voice state from the cache. */
  forget(guildId: string, userId: string) {
    return this.evict(key(guildId, userId));
  }

  /** Removes every cached voice state of a guild. */
  async forgetGuild(guildId: string) {
    await this.store?.clear(`${guildId}:`);
  }
}

function withoutMember(state: VoiceStateDto): VoiceStateDto {
  return { ...state, member: null };
}
