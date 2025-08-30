Rust Docs MCP
=================================
Provider-agnostic MCP server that crawls Rust Book documentation at https://doc.rust-lang.org/book/ and exposes tools to list discovered URLs and fetch page content.

Features
- Crawl the Rust Book site (or any given root URL) with host/path constraints
- Return the complete set of discovered URLs (unique, sorted)
- Fetch the HTML content of any specific page URL
- Concurrency controls, timeouts, and in-memory caching of the last crawl
- Runs over stdio; usable from any MCP-capable client

Requirements
- Node.js >= 18
- Network access for crawling/fetching (at runtime)

Install & Run
- npm install
- npm run build
- Run directly in repo: npx .
- Install globally (optional): npm -g i rust-docs-mcp, then run: rust-docs-mcp

The server name defaults to rust-docs-mcp and connects via stdio.

Client Examples
Example MCP-capable client registry JSON:
- mcpServers: { "rust-docs-mcp": { "command": "npx", "args": ["rust-docs-mcp"], "env": { "MCP_NAME": "rust-docs-mcp" } } }

Tools
- crawl_and_list_urls
  - Input: rootUrl(string, default https://doc.rust-lang.org/book/), maxDepth(int, 4), maxPages(int, 2000), sameHost(bool, true), samePathPrefix(bool, true), userAgent(string, rust-docs-mcp/0.1 (+MCP)), timeoutMs(int, 15000), concurrency(int 1..32, 8)
  - Output: JSON text with { rootUrl, count, urls[], stats }
- list_cached_urls
  - Input: none
  - Output: JSON text with last crawl { rootUrl, count, urls[], stats } or an error if not available
- get_page_content
  - Input: url(string, required), timeoutMs(int, 15000), userAgent(string, rust-docs-mcp/0.1 (+MCP))
  - Output: HTML as text, or a JSON error structure

Build
- npm install
- npm run build

Publish
- npm pack --dry-run
- npm publish --access public

References
- MCP SDK: https://modelcontextprotocol.io/docs/sdks
- Architecture: https://modelcontextprotocol.io/docs/learn/architecture
- Server concepts: https://modelcontextprotocol.io/docs/learn/server-concepts
- Server spec: https://modelcontextprotocol.io/specification/2025-06-18/server/index

Name Consistency & Troubleshooting
- Always use CANONICAL_ID (rust-docs-mcp) for identifiers and keys.
- Use CANONICAL_DISPLAY (Rust Docs MCP) only for UI labels.
- Do not mix different names across clients.

Consistency Matrix
- npm package name → rust-docs-mcp
- Binary name → rust-docs-mcp
- MCP server name (SDK metadata) → rust-docs-mcp
- Env default MCP_NAME → rust-docs-mcp
- Client registry key → rust-docs-mcp
- UI label → Rust Docs MCP

Conflict Cleanup
- Remove any old entries like "RustDocs" and re-add with "rust-docs-mcp".
- Ensure global .mcp.json or client registries only use "rust-docs-mcp" for keys.
- Cursor: configure in the UI only. This project does not include .cursor/mcp.json.

Worked Example
- Correct: "mcpServers": { "rust-docs-mcp": { "command": "npx", "args": ["rust-docs-mcp"] } }
- Incorrect: "RustDocs" as key (will conflict with "rust-docs-mcp").

Troubleshooting
- Node < 18: upgrade Node.js to 18+.
- Network errors/timeouts: increase timeoutMs or lower concurrency.
- Empty cache: call crawl_and_list_urls before list_cached_urls.
- Publishing: ensure build/ is present; run npm run build.

Validation Commands
- node -v (>=18)
- npm install
- npm run build
- npx .
- npm pack --dry-run

