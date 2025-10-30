import { McpServer, RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerProjectManagementTools } from './coffeedesk.js';

/**
 * Tool definitions for the Project Management MCP Server
 * 
 * Each tool requires specific OAuth scopes to control access:
 * - project:read: Read access to projects and tasks
 * - project:write: Create, update, and delete projects and tasks
 */
const toolsList = {
  // Project Tools
  get_project: {
    name: 'get_project',
    description: 'Retrieve a specific project by ID',
    requiredScopes: ['project:read'],
  },
  get_all_projects: {
    name: 'get_all_projects',
    description: 'Retrieve all projects for the organization',
    requiredScopes: ['project:read'],
  },
  create_project: {
    name: 'create_project',
    description: 'Create a new project',
    requiredScopes: ['project:write'],
  },
  delete_project: {
    name: 'delete_project',
    description: 'Delete a project by ID',
    requiredScopes: ['project:write'],
  },
  
  // Task Tools
  get_task: {
    name: 'get_task',
    description: 'Retrieve a specific task by ID',
    requiredScopes: ['project:read'],
  },
  get_all_tasks: {
    name: 'get_all_tasks',
    description: 'Retrieve all tasks for the organization',
    requiredScopes: ['project:read'],
  },
  get_project_tasks: {
    name: 'get_project_tasks',
    description: 'Retrieve all tasks for a specific project',
    requiredScopes: ['project:read'],
  },
  create_task: {
    name: 'create_task',
    description: 'Create a new task',
    requiredScopes: ['project:write'],
  },
  delete_task: {
    name: 'delete_task',
    description: 'Delete a task by ID',
    requiredScopes: ['project:write'],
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
 * @param server - The MCP server instance
 */
export function registerTools(server: McpServer) {
  registerProjectManagementTools(server);
}