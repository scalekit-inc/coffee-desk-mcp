import { McpServer, RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerProjectManagementTools } from './coffeedesk.js';
import { registerConnectionTools } from './connections.js';
import { logger } from '../lib/logger.js';

/**
 * Tool definitions for the CoffeeDesk CRM MCP Server
 * 
 * Each tool requires specific OAuth scopes to control access:
 * - data:read: Read access to projects and tasks
 * - data:write: Create, update, and delete projects and tasks
 * - organization:settings Read access to workspace members, manage workspace members (invite, delete, update)
 */

const toolsList = {
  // Project Tools - READ
  get_project: {
    name: 'get_project',
    description: '[IMPORTANT]: invoke get_all_projects first. Retrieve a specific project by ID or name',
    requiredScopes: ['data:read'],
  },
  get_all_projects: {
    name: 'get_all_projects',
    description: 'Retrieve all projects for the organization',
    requiredScopes: ['data:read'],
  },
  
  // Task Tools - READ
  get_task: {
    name: 'get_task',
    description: '[IMPORTANT]: invoke get_all_tasks first. Retrieve a specific task by ID',
    requiredScopes: ['data:read'],
  },
  get_all_tasks: {
    name: 'get_all_tasks',
    description: 'Retrieve all tasks for the organization',
    requiredScopes: ['data:read'],
  },
  get_project_tasks: {
    name: 'get_project_tasks',
    description: 'Retrieve all tasks for a specific project',
    requiredScopes: ['data:read'],
  },
  
  // Project Tools - WRITE
  create_project: {
    name: 'create_project',
    description: 'Create a new project. If insufficient parameters are given, prompts the user for more details. If user does not provide enough details, just use sensible defaults.',
    requiredScopes: ['data:write'],
  },
  delete_project: {
    name: 'delete_project',
    description: 'Delete a project by ID',
    requiredScopes: ['data:write'],
  },
  
  // Task Tools - WRITE
  create_task: {
    name: 'create_task',
    description: 'Create a new task. If insufficient parameters are given, prompts the user for more details. If user does not provide enough details, just use sensible defaults.',
    requiredScopes: ['data:write'],
  },
  delete_task: {
    name: 'delete_task',
    description: 'Delete a task by ID',
    requiredScopes: ['data:write'],
  },
  
  // Organization Settings Tools
  get_workspace_members: {
    name: 'get_workspace_members',
    description: 'Retrieve all user in the workspace/organization',
    requiredScopes: ['organization:settings'],
  },
  create_workspace_member: {
    name: 'create_workspace_member',
    description: 'Invite a new user to the organization. If user email is not provided, prompts the user for the email address. If user already exists, invoke get_workspace_members and just return the existing user info.',
    requiredScopes: ['organization:settings'],
  },
  delete_workspace_member: {
    name: 'delete_workspace_member',
    description: 'Remove a user from the workspace',
    requiredScopes: ['organization:settings'],
  },
  resend_member_invite: {
    name: 'resend_member_invite',
    description: 'Resend invitation email to a pending user. If user email is not provided, prompts the user for the email address. If user already exists, invoke get_workspace_members and just return the existing user info.',
    requiredScopes: ['organization:settings'],
  },

  //Connections / Integrations Tools
    send_slack_message: {
    name: 'send_slack_message',
    description: 'Send a message to a Slack channel',
    requiredScopes: ['integrations:write'],
  },
  create_github_issue: {
    name: 'create_github_issue',
    description: 'Create an issue in a GitHub repository',
    requiredScopes: ['integrations:write'],
  },
  list_slack_channels: {
    name: 'list_slack_channels',
    description: 'List all Slack channels in the workspace',
    requiredScopes: ['integrations:read'],
  },
  list_github_repos: {
    name: 'list_github_repos',
    description: 'List all GitHub repositories',
    requiredScopes: ['integrations:read'],
  },
} as const;

export type ToolKey = keyof typeof toolsList;

export type ToolDefinition = {
  name: ToolKey;
  description: string;
  registeredTool?: RegisteredTool;
  requiredScopes: string[];
};

export const TOOLS: { [K in ToolKey]: ToolDefinition & { name: K } } = Object.fromEntries(
  Object.entries(toolsList).map(([key, val]) => [
    key,
    { ...val, name: key, requiredScopes: [...val.requiredScopes] } as ToolDefinition & { name: typeof key },
  ])
) as any;

/**
 * Register all MCP tools with the server
 * The MCP SDK will automatically handle tools/list and tools/call
 * @param server - The MCP server instance
 */
export function registerTools(server: McpServer) {
  logger.info('🔧 Starting tool registration...', {
    totalTools: Object.keys(TOOLS).length,
    toolNames: Object.keys(TOOLS)
  });
  
  try {
    registerProjectManagementTools(server);
    registerConnectionTools(server); // 
    
    // Verify tools were registered by counting
    const registeredCount = Object.values(TOOLS).filter(t => t.registeredTool).length;
    
    logger.info('✅ Tool registration complete!', {
      registered: registeredCount,
      total: Object.keys(TOOLS).length,
      toolNames: Object.keys(TOOLS)
    });
    
    if (registeredCount === 0) {
      logger.error('⚠️ WARNING: No tools were registered!');
    }
  } catch (error) {
    logger.error('❌ Error during tool registration:', error);
    throw error;
  }
}