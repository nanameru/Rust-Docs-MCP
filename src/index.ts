import 'dotenv/config';
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio";
import { z } from "zod";

// Canonical naming
const CANONICAL_ID = "rust-docs-mcp";
const CANONICAL_DISPLAY = "Rust Docs MCP";
const CANONICAL_CONST = "RUST_DOCS_MCP";

// Server metadata
const serverName = process.env.MCP_NAME ?? CANONICAL_ID;
const serverVersion = process.env[`${CANONICAL_CONST}_VERSION`] ?? "0.1.0";

// In-memory cache for last crawl
type CrawlResult = {
  rootUrl: string;
  urls: string[];
  stats: {
    pagesFetched: number;
    errors: number;
    durationMs: number;
  };
};

let lastCrawl: CrawlResult | null = null;

// Utility: simple concurrency limiter (p-limit style)
function createLimiter(limit: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  const run = async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= limit) {
      await new Promise<void>((resolve) => queue.push(resolve));
    }
    active++;
    try {
      return await fn();
    } finally {
      active--;
      const next = queue.shift();
      if (next) next();
    }
  };
  return run;
}

// HTML link extraction (lightweight, not a full HTML parser)
function extractLinks(html: string, baseUrl: string): string[] {
  const links: string[] = [];
  const re = /href=["']([^"'#]+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const raw = m[1];
    try {
      const u = new URL(raw, baseUrl);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        links.push(u.toString());
      }
    } catch {
      // skip invalid URLs
    }
  }
  return links;
}

async function fetchWithTimeout(url: string, timeoutMs: number, userAgent?: string): Promise<string> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res: globalThis.Response = await fetch(url, {
      signal: controller.signal,
      headers: userAgent ? { 'user-agent': userAgent } : undefined,
    } as any);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(id);
  }
}

async function crawlAll(args: {
  rootUrl: string;
  maxDepth: number;
  maxPages: number;
  sameHost: boolean;
  samePathPrefix: boolean;
  userAgent?: string;
  timeoutMs: number;
  concurrency: number;
}): Promise<CrawlResult> {
  const {
    rootUrl,
    maxDepth,
    maxPages,
    sameHost,
    samePathPrefix,
    userAgent,
    timeoutMs,
    concurrency,
  } = args;

  const t0 = Date.now();
  const root = new URL(rootUrl);
  const rootHost = root.host;
  const rootPath = root.pathname.endsWith('/') ? root.pathname : root.pathname + '/';

  const scheduled = new Set<string>();
  const visited = new Set<string>();
  const discovered = new Set<string>();
  let pagesFetched = 0;
  let errors = 0;

  const limit = createLimiter(concurrency);
  const pending: Promise<void>[] = [];
  let idx = 0;

  function allow(url: URL, depth: number): boolean {
    if (depth > maxDepth) return false;
    if (sameHost && url.host !== rootHost) return false;
    if (samePathPrefix && !url.pathname.startsWith(rootPath)) return false;
    if (!['http:', 'https:'].includes(url.protocol)) return false;
    return true;
  }

  function enqueue(u: string, depth: number) {
    if (scheduled.has(u)) return;
    if (discovered.size >= maxPages) return;
    scheduled.add(u);
    discovered.add(u);
    const p = limit(async () => {
      if (visited.has(u)) return;
      visited.add(u);
      try {
        const html = await fetchWithTimeout(u, timeoutMs, userAgent);
        pagesFetched++;
        const childLinks = extractLinks(html, u);
        for (const child of childLinks) {
          try {
            const childUrl = new URL(child);
            if (!allow(childUrl, depth + 1)) continue;
            if (discovered.size >= maxPages) break;
            enqueue(childUrl.toString(), depth + 1);
          } catch {
            // skip invalid
          }
        }
      } catch (e) {
        errors++;
        // log to stderr for visibility, but keep crawling
        console.error(`[crawl] error fetching ${u}:`, (e as Error).message);
      }
    });
    pending.push(p.then(() => {}));
  }

  enqueue(root.toString(), 0);

  // Drain all dynamically-added tasks
  while (idx < pending.length) {
    const slice = pending.slice(idx);
    idx = pending.length;
    await Promise.all(slice);
  }

  const urls = Array.from(discovered).sort();
  const durationMs = Date.now() - t0;
  return {
    rootUrl: root.toString(),
    urls,
    stats: { pagesFetched, errors, durationMs },
  };
}

// Create server
const mcp = new McpServer({ name: serverName, version: serverVersion });

// Tool: crawl_and_list_urls
mcp.tool(
  "crawl_and_list_urls",
  "Crawls pages under the given root URL and returns the list of all discovered URLs (unique, sorted).",
  {
    rootUrl: z.string().default("https://doc.rust-lang.org/book/"),
    maxDepth: z.number().int().min(0).default(4),
    maxPages: z.number().int().min(1).default(2000),
    sameHost: z.boolean().default(true),
    samePathPrefix: z.boolean().default(true),
    userAgent: z.string().default(`${CANONICAL_ID}/0.1 (+MCP)`),
    timeoutMs: z.number().int().default(15000),
    concurrency: z.number().int().min(1).max(32).default(8),
  },
  async (args: any) => {
    const result = await crawlAll({
      rootUrl: args.rootUrl,
      maxDepth: args.maxDepth,
      maxPages: args.maxPages,
      sameHost: args.sameHost,
      samePathPrefix: args.samePathPrefix,
      userAgent: args.userAgent,
      timeoutMs: args.timeoutMs,
      concurrency: args.concurrency,
    });
    lastCrawl = result;
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              rootUrl: result.rootUrl,
              count: result.urls.length,
              urls: result.urls,
              stats: result.stats,
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// Tool: list_cached_urls
mcp.tool(
  "list_cached_urls",
  "Returns the URLs from the last successful crawl (without crawling again).",
  async () => {
    if (!lastCrawl) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: "No cached crawl available. Call crawl_and_list_urls first." }) },
        ],
      };
    }
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              rootUrl: lastCrawl.rootUrl,
              count: lastCrawl.urls.length,
              urls: lastCrawl.urls,
              stats: lastCrawl.stats,
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// Tool: get_page_content
mcp.tool(
  "get_page_content",
  "Fetches and returns the HTML content for a specific page URL.",
  {
    url: z.string(),
    timeoutMs: z.number().int().default(15000),
    userAgent: z.string().default(`${CANONICAL_ID}/0.1 (+MCP)`),
  },
  async (args: any) => {
    const url = args.url;
    const timeoutMs = args.timeoutMs;
    const userAgent = args.userAgent;
    try {
      const html = await fetchWithTimeout(url, timeoutMs, userAgent);
      return { content: [{ type: 'text', text: html }] };
    } catch (e) {
      return {
        content: [
          { type: 'text', text: JSON.stringify({ error: (e as Error).message, url }, null, 2) },
        ],
      };
    }
  }
);

// Connect via stdio
const transport = new StdioServerTransport();
mcp.connect(transport).catch((err: unknown) => {
  console.error(`${CANONICAL_DISPLAY} failed to start:`, err);
  process.exit(1);
});
