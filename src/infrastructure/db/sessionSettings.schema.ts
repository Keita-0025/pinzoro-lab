import { z } from "zod";

const SessionSettingsSchema = z.object({
  gameType: z.enum(["chinchiro", "blackjack"]).default("chinchiro"),
  initialChips: z.number().int().positive().default(1000),
  baseBet: z.number().int().positive().default(100),
  maxRolls: z.number().int().min(1).max(5).default(3),
  allowVita: z.boolean().default(false),
  vitaTriggerRate: z.number().min(0).max(1).default(0.15),
  chipTheme: z.enum(["classic"]).default("classic"),
});

export type SessionSettings = z.infer<typeof SessionSettingsSchema>;

export function parseSessionSettings(raw: unknown): SessionSettings {
  return SessionSettingsSchema.parse(raw);
}

export function safeParseSessionSettings(raw: unknown): SessionSettings {
  const parsed = SessionSettingsSchema.safeParse(raw);
  return parsed.success ? parsed.data : SessionSettingsSchema.parse({});
}
