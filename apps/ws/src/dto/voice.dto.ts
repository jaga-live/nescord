import { GuildMemberDto } from './guild-member.dto';

/** A member's voice connection. Cached by `bot.voiceStates` when that cache is on. */
export class VoiceStateDto {
  guildId: string;
  channelId: string | null;
  userId: string;
  sessionId: string;
  member: GuildMemberDto | null;
  deaf: boolean;
  mute: boolean;
  selfDeaf: boolean;
  selfMute: boolean;
  selfStream: boolean;
  selfVideo: boolean;
  suppress: boolean;
  requestToSpeakTimestamp: string | null;

  constructor(v: any) {
    this.guildId = v.guild_id ?? '';
    this.channelId = v.channel_id ?? null;
    this.userId = v.user_id ?? v.member?.user?.id ?? '';
    this.sessionId = v.session_id ?? '';
    this.member = v.member
      ? new GuildMemberDto({ ...v.member, guild_id: v.guild_id })
      : null;
    this.deaf = !!v.deaf;
    this.mute = !!v.mute;
    this.selfDeaf = !!v.self_deaf;
    this.selfMute = !!v.self_mute;
    this.selfStream = !!v.self_stream;
    this.selfVideo = !!v.self_video;
    this.suppress = !!v.suppress;
    this.requestToSpeakTimestamp = v.request_to_speak_timestamp ?? null;
  }
}

export interface VoiceServerUpdateDto {
  guildId: string;
  token: string;
  endpoint: string | null;
}
