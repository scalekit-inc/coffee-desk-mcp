import { McpServer, RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerProjectManagementTools } from './coffeedesk.js';
import { logger } from '../lib/logger.js';

/**
 * Tool definitions for the CoffeeDesk CRM MCP Server
 * 
 * Each tool requires specific OAuth scopes to control access:
 * - project:read: Read access to projects and tasks
 * - project:write: Create, update, and delete projects and tasks
 * - member:read: Read access to workspace members
 * - member:write: Manage workspace members (invite, delete, update)
 */
const toolsList = {
  // Project Tools - READ
  get_project: {
    name: 'get_project',
    description: 'Retrieve a specific project by ID',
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
    description: 'Retrieve a specific task by ID',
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
    description: 'Create a new project',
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
    description: 'Create a new task',
    requiredScopes: ['data:write'],
  },
  delete_task: {
    name: 'delete_task',
    description: 'Delete a task by ID',
    requiredScopes: ['data:write'],
  },
  
  // Workspace Settings Tools
  get_workspace_members: {
    name: 'get_workspace_members',
    description: 'Retrieve all members in the workspace/organization',
    requiredScopes: ['organization:settings'],
  },
  create_workspace_member: {
    name: 'create_workspace_member',
    description: 'Invite a new member to the workspace',
    requiredScopes: ['organization:settings'],
  },
  delete_workspace_member: {
    name: 'delete_workspace_member',
    description: 'Remove a member from the workspace',
    requiredScopes: ['organization:settings'],
  },
  resend_member_invite: {
    name: 'resend_member_invite',
    description: 'Resend invitation email to a pending member',
    requiredScopes: ['organization:settings'],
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