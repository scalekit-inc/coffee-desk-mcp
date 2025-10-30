import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import express from 'express';
import { logger } from './logger.js';

interface AuthenticatedRequest extends express.Request {
  user?: {
    id: string;
    email: string;
    scopes: string[];
    role: string;
  };
}

// Global context store to pass user context to tools
export const userContextStore = new Map<string, any>();

export const setupTransportRoutes = (
  app: express.Express,
  server: McpServer
) => {
  app.post('/', async (req: AuthenticatedRequest, res) => {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined, // stateless
    });
    
    // Store user context globally with a session key
    const sessionKey = `session_${Date.now()}_${Math.random()}`;
    if (req.user) {
      userContextStore.set(sessionKey, { user: req.user });
      
      logger.info('ðŸ”— Storing user context for MCP tools:', {
        sessionKey,
        hasUser: !!req.user,
        userId: req.user?.id,
        scopes: req.user?.scopes
      });
      
      // Clean up old sessions (keep only last 10)
      if (userContextStore.size > 10) {
        const keys = Array.from(userContextStore.keys());
        for (let i = 0; i < keys.length - 10; i++) {
          userContextStore.delete(keys[i]);
        }
      }
    }
    
    await server.connect(transport);
    try {
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      logger.error('Transport error:', error);
    }
  });
};