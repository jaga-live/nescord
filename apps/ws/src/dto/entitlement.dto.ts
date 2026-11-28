export class EntitlementDto {
  id: string;
  skuId: string;
  applicationId: string;
  userId: string | null;
  guildId: string | null;
  /** 8 application subscription, 1 purchase, 4 test mode purchase, ... */
  type: number;
  deleted: boolean;
  /** One-time purchases only. */
  consumed: boolean;
  startsAt: string | null;
  /** `null` for entitlements that do not expire. */
  endsAt: string | null;

  constructor(e: any) {
    this.id = e.id;
    this.skuId = e.sku_id;
    this.applicationId = e.application_id;
    this.userId = e.user_id ?? null;
    this.guildId = e.guild_id ?? null;
    this.type = e.type;
    this.deleted = !!e.deleted;
    this.consumed = !!e.consumed;
    this.startsAt = e.starts_at ?? null;
    this.endsAt = e.ends_at ?? null;
  }
}
