import { UserDto } from './guild-member.dto';

export class GuildScheduledEventDto {
  id: string;
  guildId: string;
  /** `null` for external events. */
  channelId: string | null;
  creatorId: string | null;
  creator: UserDto | null;
  name: string;
  description: string | null;
  scheduledStartTime: string;
  scheduledEndTime: string | null;
  /** 1 scheduled, 2 active, 3 completed, 4 canceled. */
  status: number;
  /** 1 stage, 2 voice, 3 external. */
  entityType: number;
  /** Set for external events. */
  location: string | null;
  /** Only sent when asked for with `with_user_count`. */
  userCount: number | null;
  image: string | null;

  constructor(e: any) {
    this.id = e.id;
    this.guildId = e.guild_id;
    this.channelId = e.channel_id ?? null;
    this.creatorId = e.creator_id ?? null;
    this.creator = e.creator ? new UserDto(e.creator) : null;
    this.name = e.name;
    this.description = e.description ?? null;
    this.scheduledStartTime = e.scheduled_start_time;
    this.scheduledEndTime = e.scheduled_end_time ?? null;
    this.status = e.status;
    this.entityType = e.entity_type;
    this.location = e.entity_metadata?.location ?? null;
    this.userCount = e.user_count ?? null;
    this.image = e.image ?? null;
  }
}

export interface GuildScheduledEventUserDto {
  eventId: string;
  userId: string;
  guildId: string;
}
