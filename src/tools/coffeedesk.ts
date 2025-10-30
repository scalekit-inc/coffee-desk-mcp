import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { logger } from '../lib/logger.js';
import { TOOLS } from './index.js';
import { validateToolScopes } from '../lib/middleware.js';
import { userContextStore } from '../lib/transport.js';

/**
 * Project Management API Configuration
 * Base URL for the backend API that handles project and task data
 */
const API_BASE_URL = process.env.API_BASE_URL || '';
const API_SECRET_KEY = process.env.API_SECRET_KEY || '';

// Log API configuration for debugging
logger.info('🔧 Project Management API Configuration:', {
  baseUrl: API_BASE_URL,
  hasApiKey: !!API_SECRET_KEY,
  apiKeyLength: API_SECRET_KEY.length,
  apiKeyPrefix: API_SECRET_KEY.substring(0, 8) + '...'
});

/**
 * Helper function to make authenticated API calls
 * Uses the API secret key for backend authentication
 */
async function makeAuthenticatedRequest(endpoint: string, options: RequestInit = {}) {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-API-Key': API_SECRET_KEY,
    };
    
    if (options.headers) {
      Object.assign(headers, options.headers);
    }

    // Debug log for API requests
    logger.info('🔗 Making API request:', {
      endpoint: `${API_BASE_URL}${endpoint}`,
      method: options.method || 'GET',
      hasApiKey: !!headers['X-API-Key'],
      apiKeyPrefix: headers['X-API-Key']?.substring(0, 8) + '...'
    });

    const response = await fetch(`${API_BASE_URL}${endpoint}`, { 
      ...options, 
      headers 
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(`API request failed: ${response.status} ${response.statusText} - ${errorData.error || 'Unknown error'}`);
    }

    return await response.json();
  } catch (error) {
    logger.error(`API request failed for ${endpoint}:`, error);
    throw error;
  }
}

/**
 * Helper function to validate user scopes for a tool
 * Checks if the user has the required permissions to use the tool
 */
function validateUserScopes(context: any, toolName: keyof typeof TOOLS): boolean {
  // Get the most recent user context from the global store
  let user = null;
  
  // Try to find the most recent user context
  const sessions = Array.from(userContextStore.entries());
  if (sessions.length > 0) {
    // Get the most recent session (highest timestamp)
    sessions.sort((a, b) => {
      const aTime = parseInt(a[0].split('_')[1]);
      const bTime = parseInt(b[0].split('_')[1]);
      return bTime - aTime;
    });
    user = sessions[0][1]?.user;
  }
  
  logger.info('🔐 Tool scope validation:', {
    toolName,
    hasContext: !!context,
    hasUser: !!user,
    sessionsCount: sessions.length,
    userId: user?.id,
    userScopes: user?.scopes
  });
  
  if (!user) {
    logger.warn('No user context found for scope validation');
    return false;
  }

  const requiredScopes = TOOLS[toolName].requiredScopes;
  const userScopes = user.scopes || [];

  const hasValidScope = validateToolScopes(userScopes, requiredScopes);
  
  if (!hasValidScope) {
    logger.warn(`User lacks required scopes for tool ${toolName}`, {
      userId: user.id,
      userScopes,
      requiredScopes
    });
  }

  return hasValidScope;
}

/**
 * Register all Project Management tools with the MCP server
 * @param server - The MCP server instance
 */
export function registerProjectManagementTools(server: McpServer) {
  
  // ============================================================
  // PROJECT TOOLS
  // ============================================================
  
  /**
   * Get a specific project by ID
   * Requires: project:read scope
   */
  TOOLS.get_project.registeredTool = server.tool(
    TOOLS.get_project.name,
    TOOLS.get_project.description,
    {
      id: z.string().describe('Project ID')
    },
    async (args: any, context: any) => {
      logger.info('📋 Invoked get_project tool', { projectId: args.id });
      
      // Validate user has required scopes
      if (!validateUserScopes(context, 'get_project')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need project:read scope to view projects.' 
          }] 
        };
      }

      try {
        const project = await makeAuthenticatedRequest(`/projects/${args.id}`);
        return { 
          content: [{ 
            type: 'text', 
            text: JSON.stringify(project, null, 2) 
          }] 
        };
      } catch (error) {
        return { 
          content: [{ 
            type: 'text', 
            text: `Error fetching project: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

  /**
   * Get all projects for the organization
   * Requires: project:read scope
   */
  TOOLS.get_all_projects.registeredTool = server.tool(
    TOOLS.get_all_projects.name,
    TOOLS.get_all_projects.description,
    {},
    async (_args: any, context: any) => {
      logger.info('📋 Invoked get_all_projects tool');
      
      if (!validateUserScopes(context, 'get_all_projects')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need project:read scope to view projects.' 
          }] 
        };
      }

      try {
        const projects = await makeAuthenticatedRequest('/projects');
        return { 
          content: [{ 
            type: 'text', 
            text: JSON.stringify(projects, null, 2) 
          }] 
        };
      } catch (error) {
        return { 
          content: [{ 
            type: 'text', 
            text: `Error fetching projects: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

  /**
   * Create a new project
   * Requires: project:write scope
   */
  TOOLS.create_project.registeredTool = server.tool(
    TOOLS.create_project.name,
    TOOLS.create_project.description,
    {
      name: z.string().describe('Project name'),
      description: z.string().optional().describe('Project description'),
      priority: z.enum(['P1', 'P2', 'P3']).optional().describe('Project priority (P1=High, P2=Medium, P3=Low)'),
      status: z.enum(['Backlog', 'Todo', 'InProgress', 'Done']).optional().describe('Project status'),
      owner_id: z.string().optional().describe('Project owner user ID')
    },
    async (args: any, context: any) => {
      logger.info('✏️ Invoked create_project tool', { projectName: args.name });
      
      if (!validateUserScopes(context, 'create_project')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need project:write scope to create projects.' 
          }] 
        };
      }

      try {
        const project = await makeAuthenticatedRequest('/projects', {
          method: 'POST',
          body: JSON.stringify(args)
        });
        return { 
          content: [{ 
            type: 'text', 
            text: JSON.stringify(project, null, 2) 
          }] 
        };
      } catch (error) {
        return { 
          content: [{ 
            type: 'text', 
            text: `Error creating project: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

  /**
   * Delete a project by ID
   * Requires: project:write scope
   */
  TOOLS.delete_project.registeredTool = server.tool(
    TOOLS.delete_project.name,
    TOOLS.delete_project.description,
    {
      id: z.string().describe('Project ID to delete')
    },
    async (args: any, context: any) => {
      logger.info('🗑️ Invoked delete_project tool', { projectId: args.id });
      
      if (!validateUserScopes(context, 'delete_project')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need project:write scope to delete projects.' 
          }] 
        };
      }

      try {
        const result = await makeAuthenticatedRequest(`/projects/${args.id}`, {
          method: 'DELETE'
        });
        return { 
          content: [{ 
            type: 'text', 
            text: JSON.stringify(result, null, 2) 
          }] 
        };
      } catch (error) {
        return { 
          content: [{ 
            type: 'text', 
            text: `Error deleting project: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

  // ============================================================
  // TASK TOOLS
  // ============================================================

  /**
   * Get a specific task by ID
   * Requires: project:read scope
   */
  TOOLS.get_task.registeredTool = server.tool(
    TOOLS.get_task.name,
    TOOLS.get_task.description,
    {
      id: z.string().describe('Task ID')
    },
    async (args: any, context: any) => {
      logger.info('✅ Invoked get_task tool', { taskId: args.id });
      
      if (!validateUserScopes(context, 'get_task')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need project:read scope to view tasks.' 
          }] 
        };
      }

      try {
        const task = await makeAuthenticatedRequest(`/tasks/${args.id}`);
        return { 
          content: [{ 
            type: 'text', 
            text: JSON.stringify(task, null, 2) 
          }] 
        };
      } catch (error) {
        return { 
          content: [{ 
            type: 'text', 
            text: `Error fetching task: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

  /**
   * Get all tasks for the organization
   * Requires: project:read scope
   */
  TOOLS.get_all_tasks.registeredTool = server.tool(
    TOOLS.get_all_tasks.name,
    TOOLS.get_all_tasks.description,
    {},
    async (_args: any, context: any) => {
      logger.info('✅ Invoked get_all_tasks tool');
      
      if (!validateUserScopes(context, 'get_all_tasks')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need project:read scope to view tasks.' 
          }] 
        };
      }

      try {
        const tasks = await makeAuthenticatedRequest('/tasks');
        return { 
          content: [{ 
            type: 'text', 
            text: JSON.stringify(tasks, null, 2) 
          }] 
        };
      } catch (error) {
        return { 
          content: [{ 
            type: 'text', 
            text: `Error fetching tasks: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

  /**
   * Get all tasks for a specific project
   * Requires: project:read scope
   */
  TOOLS.get_project_tasks.registeredTool = server.tool(
    TOOLS.get_project_tasks.name,
    TOOLS.get_project_tasks.description,
    {
      project_id: z.string().describe('Project ID to get tasks for')
    },
    async (args: any, context: any) => {
      logger.info('✅ Invoked get_project_tasks tool', { projectId: args.project_id });
      
      if (!validateUserScopes(context, 'get_project_tasks')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need project:read scope to view tasks.' 
          }] 
        };
      }

      try {
        const tasks = await makeAuthenticatedRequest(`/tasks?project_id=${args.project_id}`);
        return { 
          content: [{ 
            type: 'text', 
            text: JSON.stringify(tasks, null, 2) 
          }] 
        };
      } catch (error) {
        return { 
          content: [{ 
            type: 'text', 
            text: `Error fetching project tasks: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

  /**
   * Create a new task
   * Requires: project:write scope
   */
  TOOLS.create_task.registeredTool = server.tool(
    TOOLS.create_task.name,
    TOOLS.create_task.description,
    {
      name: z.string().describe('Task name'),
      description: z.string().optional().describe('Task description'),
      project_id: z.string().optional().describe('Project ID to associate task with'),
      priority: z.enum(['P1', 'P2', 'P3']).optional().describe('Task priority (P1=High, P2=Medium, P3=Low)'),
      status: z.enum(['Backlog', 'Todo', 'InProgress', 'Done']).optional().describe('Task status'),
      assignee_id: z.string().optional().describe('User ID to assign task to')
    },
    async (args: any, context: any) => {
      logger.info('✏️ Invoked create_task tool', { taskName: args.name });
      
      if (!validateUserScopes(context, 'create_task')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need project:write scope to create tasks.' 
          }] 
        };
      }

      try {
        const task = await makeAuthenticatedRequest('/tasks', {
          method: 'POST',
          body: JSON.stringify(args)
        });
        return { 
          content: [{ 
            type: 'text', 
            text: JSON.stringify(task, null, 2) 
          }] 
        };
      } catch (error) {
        return { 
          content: [{ 
            type: 'text', 
            text: `Error creating task: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

  /**
   * Delete a task by ID
   * Requires: project:write scope
   */
  TOOLS.delete_task.registeredTool = server.tool(
    TOOLS.delete_task.name,
    TOOLS.delete_task.description,
    {
      id: z.string().describe('Task ID to delete')
    },
    async (args: any, context: any) => {
      logger.info('🗑️ Invoked delete_task tool', { taskId: args.id });
      
      if (!validateUserScopes(context, 'delete_task')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need project:write scope to delete tasks.' 
          }] 
        };
      }

      try {
        const result = await makeAuthenticatedRequest(`/tasks/${args.id}`, {
          method: 'DELETE'
        });
        return { 
          content: [{ 
            type: 'text', 
            text: JSON.stringify(result, null, 2) 
          }] 
        };
      } catch (error) {
        return { 
          content: [{ 
            type: 'text', 
            text: `Error deleting task: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

  logger.info('✅ All Project Management tools registered successfully');
}