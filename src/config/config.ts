import dotenv from 'dotenv';

dotenv.config();

interface Config {
  serverName: string;
  serverVersion: string;
  port: number;
  scalekitEnvironmentUrl: string;
  scalekitClientId: string;
  scalekitClientSecret: string;
  logLevel: string;
  mcpServerId: string;
  protectedResourceMetadata: string;
  publicUrl: string;
}

const PORT = 3002;

export const config: Config = {
  serverName: 'CoffeeDesk CRM MCP Server',
  serverVersion: '1.0.0',
  port: PORT,
  scalekitEnvironmentUrl: process.env.SCALEKIT_ENVIRONMENT_URL || '',
  scalekitClientId: process.env.SCALEKIT_CLIENT_ID || '',
  scalekitClientSecret: process.env.SCALEKIT_CLIENT_SECRET || '',
  logLevel: 'info',
  mcpServerId: process.env.MCP_SERVER_ID || '',
  protectedResourceMetadata: process.env.PROTECTED_RESOURCE_METADATA || '',
  publicUrl: process.env.PUBLIC_URL || '',
  
};