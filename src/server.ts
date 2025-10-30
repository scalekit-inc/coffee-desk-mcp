#!/usr/bin/env node

/**
 * CoffeeDesk CRM MCP Server
 * 
 * This is the main entry point for the MCP (Model Context Protocol) server
 * that provides tools for interacting with the CoffeeDesk CRM API.
 * 
 * Features:
 * - OAuth 2.0 authentication via Scalekit
 * - Scope-based access control
 * - Dynamic client registration
 * - MCP tools for CRM operations (Leads, Tasks, Users, Activities, Notes)
 */

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { config } from './config/config.js';
import { logger } from './lib/logger.js';
import { authMiddleware } from './lib/middleware.js';
import { oauthRouter } from './lib/auth.js';
import { setupTransportRoutes } from './lib/transport.js';
import { registerTools } from './tools/index.js';

/**
 * Initialize Express application
 * Sets up middleware for security, CORS, and request parsing
 */
const app = express();

// ============================================================
// MIDDLEWARE CONFIGURATION
// ============================================================

// Security middleware - adds various HTTP headers for security
app.use(helmet({
  // Allow cross-origin requests for MCP clients
  crossOriginResourcePolicy: { policy: "cross-origin" },
  // Disable some strict policies that might interfere with OAuth
  contentSecurityPolicy: false
}));

// CORS configuration - allow requests from any origin for development
// In production, you should restrict this to specific domains
app.use(cors({
  origin: true, // Allow all origins for development
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'Origin', 'X-Requested-With'],
  exposedHeaders: ['WWW-Authenticate']
}));

// Parse JSON request bodies
app.use(express.json());

// Parse URL-encoded request bodies
app.use(express.urlencoded({ extended: true }));

// ============================================================
// LOGGING MIDDLEWARE
// ============================================================

// Log all incoming requests for debugging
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

/**
 * OAuth and discovery routes
 * These endpoints handle:
 * - OAuth discovery (.well-known/oauth-protected-resource)
 * - Client registration (/register)
 * - OAuth authorization flow (/oauth/authorize, /oauth/token, /oauth/callback)
 * - Health check (/health)
 * - MCP metadata (/mcp-metadata)
 */
app.use(oauthRouter);

// ============================================================
// MCP SERVER INITIALIZATION
// ============================================================

/**
 * Initialize the MCP server
 * The MCP server handles tool registration and execution
 */
const mcpServer = new McpServer({
  name: config.serverName,
  version: config.serverVersion,
});

// Register all CRM tools (leads, tasks, users, activities, notes)
registerTools(mcpServer);

logger.info('🔧 MCP Server initialized:', {
  name: config.serverName,
  version: config.serverVersion
});

// ============================================================
// ROUTES - PROTECTED ENDPOINTS (AUTH REQUIRED)
// ============================================================

/**
 * Apply authentication middleware to all MCP endpoints
 * This validates the Bearer token and extracts user information
 */
app.use('/', authMiddleware);

/**
 * Set up MCP transport routes
 * This handles the MCP protocol communication
 */
setupTransportRoutes(app, mcpServer);

// ============================================================
// ERROR HANDLING
// ============================================================

/**
 * Global error handler
 * Catches any unhandled errors and returns a proper error response
 */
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

/**
 * Start the HTTP server
 */
const server = app.listen(config.port, () => {
  logger.info('🚀 CoffeeDesk CRM MCP Server Started', {
    port: config.port,
    publicUrl: config.publicUrl,
    environment: process.env.NODE_ENV || 'development',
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
    step3: 'Add this server to Claude Desktop or use with any MCP client',
    step4: 'Start using the CRM tools!'
  });
});

/**
 * Graceful shutdown handler
 * Properly close the server when receiving termination signals
 */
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

/**
 * Unhandled promise rejection handler
 * Log unhandled promise rejections
 */
process.on('unhandledRejection', (reason, promise) => {
  logger.error('❌ Unhandled Promise Rejection:', {
    reason,
    promise
  });
});

export default app;
