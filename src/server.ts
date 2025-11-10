#!/usr/bin/env node

import express from 'express';
import helmet from 'helmet';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { config } from './config/config.js';
import { logger } from './lib/logger.js';
import { authMiddleware } from './lib/middleware.js';
import { oauthRouter } from './lib/auth.js';
import { setupTransportRoutes } from './lib/transport.js';
import { registerTools } from './tools/index.js';

const app = express();

// ============================================================
// MIDDLEWARE CONFIGURATION
// ============================================================

// Security middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: false
}));

// CORS configuration - Manual setup to avoid path parsing errors
// CORS configuration - Manual setup to avoid path parsing errors
app.use((req, res, next) => {
  const origin = req.headers.origin || '*';
  
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
  
  // ADD mcp-protocol-version here! ↓
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept, Origin, X-Requested-With, mcp-protocol-version');
  
  res.setHeader('Access-Control-Expose-Headers', 'WWW-Authenticate');
  res.setHeader('Access-Control-Allow-Credentials', 'false');
  
  // Handle OPTIONS preflight
  if (req.method === 'OPTIONS') {
    logger.info('🔄 CORS Preflight:', {
      origin: req.headers.origin,
      method: req.headers['access-control-request-method'],
      headers: req.headers['access-control-request-headers']
    });
    return res.status(204).end();
  }
  
  next();
});

// Parse JSON request bodies
app.use(express.json());

// Parse URL-encoded request bodies
app.use(express.urlencoded({ extended: true }));

// ============================================================
// LOGGING MIDDLEWARE
// ============================================================

app.use((req, res, next) => {
  logger.info(`📥 ${req.method} ${req.path}`, {
    headers: {
      authorization: req.headers.authorization ? 'Bearer ***' : 'none',
      'content-type': req.headers['content-type']
    },
    body: req.body?.method || (Object.keys(req.body).length > 0 ? 'present' : 'empty')
  });
  next();
});

// ============================================================
// ROUTES - PUBLIC ENDPOINTS (NO AUTH REQUIRED)
// ============================================================

app.use(oauthRouter);

// ============================================================
// MCP SERVER INITIALIZATION
// ============================================================

const mcpServer = new McpServer({
  name: config.serverName,
  version: config.serverVersion,
});

registerTools(mcpServer);

logger.info('🔧 MCP Server initialized:', {
  name: config.serverName,
  version: config.serverVersion
});

// ============================================================
// ROUTES - PROTECTED ENDPOINTS (AUTH REQUIRED)
// ============================================================

app.use('/', authMiddleware);

setupTransportRoutes(app, mcpServer);

// ============================================================
// ERROR HANDLING
// ============================================================

app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error('❌ Unhandled error:', {
    error: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method
  });

  res.status(err.status || 500).json({
    error: 'internal_server_error',
    error_description: err.message || 'An unexpected error occurred'
  });
});

// ============================================================
// SERVER STARTUP
// ============================================================

const server = app.listen(config.port, () => {
  logger.info('🚀 CoffeeDesk PM App MCP Server Started', {
    port: config.port,
    publicUrl: config.publicUrl,
    environment: process.env.NODE_ENV || '',
    endpoints: {
      health: `${config.publicUrl}/health`,
      discovery: `${config.publicUrl}/.well-known/oauth-protected-resource`,
      authorization: `${config.publicUrl}/oauth/authorize`,
      token: `${config.publicUrl}/oauth/token`,
      registration: `${config.publicUrl}/register`,
      mcpMetadata: `${config.publicUrl}/mcp-metadata`
    }
  });
  
  logger.info('💡 Next steps:', {
    step1: 'Configure your Scalekit application with the endpoints above',
    step2: 'Update your .env file with Scalekit credentials',
    step3: 'Add this server to Claude Desktop, MCP Jam or use with any MCP client',
    step4: 'Start using the CRM tools!'
  });
});

// Graceful shutdown handlers
process.on('SIGTERM', () => {
  logger.info('🛑 SIGTERM signal received: closing HTTP server');
  server.close(() => {
    logger.info('✅ HTTP server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  logger.info('🛑 SIGINT signal received: closing HTTP server');
  server.close(() => {
    logger.info('✅ HTTP server closed');
    process.exit(0);
  });
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('❌ Unhandled Promise Rejection:', {
    reason,
    promise
  });
});

export default app;