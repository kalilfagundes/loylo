import type { Tables } from "#/lib/supabase/database.types";
import type { PassBalance } from "#/lib/wallet/balance";

/** What the member's passes show: their points, or their stamps. */
export function toPassBalance(
	program: Pick<Tables<"programs">, "kind" | "stamp_card_size">,
	member: Pick<Tables<"members">, "points" | "stamps">,
): PassBalance {
	return program.kind === "stamps"
		? {
				kind: "stamps",
				stamps: member.stamps,
				cardSize: program.stamp_card_size,
			}
		: { kind: "points", points: member.points };
}
