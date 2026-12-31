import { type SchemaType, schema, t } from "@colyseus/schema";

/**
 * The part of the world every browser receives. Colyseus sends only the fields that
 * changed, so a player standing still costs no traffic. Small number types keep a
 * moving player to a few bytes per update. Field meanings: PublicPlayer in shared.
 */
export const PlayerState = schema(
  {
    name: t.string(),
    look: t.uint8(),
    x: t.int16(),
    y: t.int16(),
    z: t.int16(),
    yaw: t.uint16(),
    anim: t.uint8(),
    away: t.boolean(),
  },
  "PlayerState",
);
export type PlayerState = SchemaType<typeof PlayerState>;

export const VillageState = schema({ players: t.map(PlayerState) }, "VillageState");
export type VillageState = SchemaType<typeof VillageState>;
