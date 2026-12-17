import handler from "@tanstack/react-start/server-entry";

import { runReminderJob } from "#/features/reminders/reminders.server";

/** What a Worker's scheduled handler gets to keep running after it returns. */
interface ScheduledContext {
	waitUntil(promise: Promise<unknown>): void;
}

/**
 * Worker entry (`main` in `wrangler.jsonc`): TanStack Start answers requests,
 * and the cron triggers send return reminders.
 */
export default {
	fetch: handler.fetch,
	scheduled(_controller: unknown, _env: unknown, context: ScheduledContext) {
		context.waitUntil(runReminderJob());
	},
};
