/**
 * DiveDeck MCP server: turns Claude Code / Claude Desktop (or Codex with a ChatGPT plan) into
 * your AI dive companion, on your own subscription. No API key needed: the client's model does the work,
 * this server exposes your dive log, the analytics, and tools to fill in what the computer doesn't record.
 *
 * It reads and writes the dive files in the data folder (see lib/server/paths.ts).
 *
 *   claude mcp add --scope user divedeck -- <path-to-bun> <path-to-repo>/mcp/server.ts
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { MCP_INSTRUCTIONS } from "../lib/coach";
import { registerDiveTools } from "./tools/dives";
import { registerKitTools } from "./tools/kit";
import { registerPrompts } from "./tools/prompts";
import { registerSiteTools } from "./tools/sites";
import { registerTripTools } from "./tools/trips";

const server = new McpServer({ name: "divedeck", title: "DiveDeck", version: "0.3.0" }, { instructions: MCP_INSTRUCTIONS });
registerDiveTools(server);
registerKitTools(server);
registerTripTools(server);
registerSiteTools(server);
registerPrompts(server);

async function main() {
  await server.connect(new StdioServerTransport());
}

main().catch((err) => {
  console.error("DiveDeck MCP server failed:", err);
  process.exit(1);
});
