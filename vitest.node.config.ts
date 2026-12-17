// Unit tests in Node: the Workers test pool (`bun run test`) does not start on Windows.
import { defineConfig } from "vitest/config";
export default defineConfig({
	resolve: { tsconfigPaths: true },
	test: { environment: "node" },
});
