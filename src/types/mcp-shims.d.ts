declare module '@modelcontextprotocol/sdk/server/stdio' {
  export class StdioServerTransport {
    constructor(...args: any[]);
  }
}

declare module '@modelcontextprotocol/sdk/server/mcp' {
  export class McpServer {
    constructor(info: { name: string; version: string }, options?: any);
    connect(transport: any): Promise<void>;
    tool: (...args: any[]) => any;
  }
}

