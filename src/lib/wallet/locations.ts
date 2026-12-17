import { z } from "zod";

/**
 * Both wallets take at most 10 locations per pass (Apple `locations`) or per
 * class (Google `merchantLocations`).
 */
export const MAX_WALLET_LOCATIONS = 10;

/** A store whose surroundings make the pass relevant. */
export const walletLocationSchema = z.object({
	latitude: z.number().min(-90).max(90),
	longitude: z.number().min(-180).max(180),
	/** Apple shows it on the lock screen; Google shows its own notification. */
	message: z.string().trim().min(1).max(60),
});

export const walletLocationsSchema = z
	.array(walletLocationSchema)
	.max(MAX_WALLET_LOCATIONS);

export type WalletLocation = z.output<typeof walletLocationSchema>;
