export interface PresenceActivityDto {
  id: string;
  name: string;
  type: number;
  state: string | null;
  details: string | null;
  url: string | null;
  createdAt: number;
}

export interface ClientStatusDto {
  desktop?: string;
  mobile?: string;
  web?: string;
}

export class PresenceUpdateDto {
  userId: string;
  guildId: string | null;
  status: string;
  clientStatus: ClientStatusDto;
  activities: PresenceActivityDto[];

  constructor(p: any) {
    this.userId = p.user?.id ?? p.user_id ?? '';
    this.guildId = p.guild_id ?? null;
    this.status = p.status ?? 'offline';
    this.clientStatus = p.client_status ?? {};
    this.activities = (p.activities ?? []).map((a: any) => ({
      id: a.id ?? '',
      name: a.name ?? '',
      type: a.type ?? 0,
      state: a.state ?? null,
      details: a.details ?? null,
      url: a.url ?? null,
      createdAt: a.created_at ?? 0,
    }));
  }
}
