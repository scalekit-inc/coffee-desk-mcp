import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { logger } from '../lib/logger.js';
import { TOOLS } from './index.js';
import { validateToolScopes } from '../lib/middleware.js';
import { userContextStore } from '../lib/transport.js';

/**
 * CoffeeDesk CRM API Configuration
 * Base URL for the backend API that handles CRM data
 */
const API_BASE_URL = process.env.API_BASE_URL || '';

// Log API configuration for debugging
logger.info('🔧 CoffeeDesk CRM API Configuration:', {
  baseUrl: API_BASE_URL,
});

/**
 * Helper function to make authenticated API calls to CoffeeDesk CRM
 * Uses the user's access token passed from the auth middleware
 */

async function makeAuthenticatedRequest(endpoint: string, accessToken?: string, options: RequestInit = {}) {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    
    // Add access token as cookie for CoffeeDesk authentication
    if (accessToken) {
      headers['Cookie'] = `auth_access_token=${accessToken}`;
    }
    
    if (options.headers) {
      Object.assign(headers, options.headers);
    }

    // Debug log for API requests
    logger.info('🔗 Making CRM API request:', {
      endpoint: `${API_BASE_URL}${endpoint}`,
      method: options.method || 'GET',
      hasAccessToken: !!accessToken
    });

    const response = await fetch(`${API_BASE_URL}${endpoint}`, { 
      ...options, 
      headers 
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger.error('[CRM] API request failed:', {
        status: response.status,
        errorBody: errorText.substring(0, 200)
      });
      
      try {
        const errorData = JSON.parse(errorText);
        throw new Error(`CRM API error: ${response.status} - ${errorData.error || 'Unknown error'}`);
      } catch {
        throw new Error(`CRM API error: ${response.status} ${response.statusText}`);
      }
    }

    return await response.json();
  } catch (error) {
    logger.error(`CRM API request failed for ${endpoint}:`, error);
    throw error;
  }
}

/**
 * Helper function to get user context and access token
 */
function getUserContext(context: any) {
  // Get the most recent user context from the global store
  const sessions = Array.from(userContextStore.entries());
  if (sessions.length > 0) {
    // Get the most recent session (highest timestamp)
    sessions.sort((a, b) => {
      const aTime = parseInt(a[0].split('_')[1]);
      const bTime = parseInt(b[0].split('_')[1]);
      return bTime - aTime;
    });
    return sessions[0][1];
  }
  
  return null;
}

/**
 * Helper function to validate user scopes for a tool
 * Checks if the user has the required permissions to use the tool
 */
function validateUserScopes(context: any, toolName: keyof typeof TOOLS): boolean {
  const userContext = getUserContext(context);
  
  logger.info('🔐 Tool scope validation:', {
    toolName,
    hasContext: !!userContext,
    hasUser: !!userContext?.user,
    userId: userContext?.user?.id,
    userScopes: userContext?.user?.scopes
  });
  
  if (!userContext?.user) {
    logger.warn('No user context found for scope validation');
    return false;
  }

  const requiredScopes = TOOLS[toolName].requiredScopes;
  const userScopes = userContext.user.scopes || [];

  const hasValidScope = validateToolScopes(userScopes, requiredScopes);
  
  if (!hasValidScope) {
    logger.warn(`User lacks required scopes for tool ${toolName}`, {
      userId: userContext.user.id,
      userScopes,
      requiredScopes
    });
  }

  return hasValidScope;
}

/**
 * Register all CoffeeDesk CRM tools with the MCP server
 * @param server - The MCP server instance
 */
export function registerProjectManagementTools(server: McpServer) {
  
  // ============================================================
  // PROJECT TOOLS
  // ============================================================
  
  TOOLS.get_project.registeredTool = server.tool(
    TOOLS.get_project.name,
    TOOLS.get_project.description,
    {
      id: z.string().describe('Project ID')
    },
    async (args: any, context: any) => {
      logger.info('📋 Invoked get_project tool', { projectId: args.id });
      
      if (!validateUserScopes(context, 'get_project')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need data:read scope to view projects.' 
          }] 
        };
      }

      const userContext = getUserContext(context);
      try {
        const project = await makeAuthenticatedRequest(`/api/projects/${args.id}`, userContext?.accessToken);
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
            text: 'Error: Insufficient permissions. You need data:read scope to view projects.' 
          }] 
        };
      }

      const userContext = getUserContext(context);
      try {
        const projects = await makeAuthenticatedRequest('/api/projects', userContext?.accessToken);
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

  TOOLS.create_project.registeredTool = server.tool(
    TOOLS.create_project.name,
    TOOLS.create_project.description,
    {
      name: z.string().describe('Project name'),
      description: z.string().optional().describe('Project description'),
      priority: z.enum(['P1', 'P2', 'P3']).optional().describe('Project priority (P1=High, P2=Medium, P3=Low)'),
      status: z.enum(['Backlog', 'Todo', 'InProgress', 'Done']).optional().describe('Project status')
      // owner_id removed - API doesn't support assignment on creation
    },
    async (args: any, context: any) => {
      logger.info('✏️ Invoked create_project tool', { projectName: args.name });
      
      if (!validateUserScopes(context, 'create_project')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need data:write scope to create projects.' 
          }] 
        };
      }

      const userContext = getUserContext(context);
      try {
        // Build project data without owner_id - explicitly construct object
        const projectData: any = {
          name: args.name,
          organization_id: userContext?.user?.organizationId
        };
        
        // Only add optional fields if they exist
        if (args.description) projectData.description = args.description;
        if (args.priority) projectData.priority = args.priority;
        if (args.status) projectData.status = args.status;
        
        logger.info('📝 Creating project with data:', { projectData });
        const project = await makeAuthenticatedRequest('/api/projects', userContext?.accessToken, {
          method: 'POST',
          body: JSON.stringify(projectData)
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
            text: 'Error: Insufficient permissions. You need data:write scope to delete projects.' 
          }] 
        };
      }

      const userContext = getUserContext(context);
      try {
        const result = await makeAuthenticatedRequest(`/api/projects/${args.id}`, userContext?.accessToken, {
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
            text: 'Error: Insufficient permissions. You need data:read scope to view tasks.' 
          }] 
        };
      }

      const userContext = getUserContext(context);
      try {
        const task = await makeAuthenticatedRequest(`/api/tasks/${args.id}`, userContext?.accessToken);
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
            text: 'Error: Insufficient permissions. You need data:read scope to view tasks.' 
          }] 
        };
      }

      const userContext = getUserContext(context);
      try {
        const tasks = await makeAuthenticatedRequest('/api/tasks', userContext?.accessToken);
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
            text: 'Error: Insufficient permissions. You need data:read scope to view tasks.' 
          }] 
        };
      }

      const userContext = getUserContext(context);
      try {
        const tasks = await makeAuthenticatedRequest(`/api/tasks?project_id=${args.project_id}`, userContext?.accessToken);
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

  TOOLS.create_task.registeredTool = server.tool(
    TOOLS.create_task.name,
    TOOLS.create_task.description,
    {
      name: z.string().describe('Task name'),
      description: z.string().optional().describe('Task description'),
      project_id: z.string().optional().describe('Project ID to associate task with'),
      priority: z.enum(['P1', 'P2', 'P3']).optional().describe('Task priority (P1=High, P2=Medium, P3=Low)'),
      status: z.enum(['Backlog', 'Todo', 'InProgress', 'Done']).optional().describe('Task status')
      // assignee_id removed - API doesn't support assignment on creation
    },
    async (args: any, context: any) => {
      logger.info('✏️ Invoked create_task tool', { taskName: args.name });
      
      if (!validateUserScopes(context, 'create_task')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need data:write scope to create tasks.' 
          }] 
        };
      }

      const userContext = getUserContext(context);
      try {
        // Build task data without assignee_id - explicitly construct object
        const taskData: any = {
          name: args.name,
          organization_id: userContext?.user?.organizationId
        };
        
        // Only add optional fields if they exist
        if (args.description) taskData.description = args.description;
        if (args.project_id) taskData.project_id = args.project_id;
        if (args.priority) taskData.priority = args.priority;
        if (args.status) taskData.status = args.status;

        logger.info('📝 Creating task with data:', { taskData });

        const task = await makeAuthenticatedRequest('/api/tasks', userContext?.accessToken, {
          method: 'POST',
          body: JSON.stringify(taskData)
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
            text: 'Error: Insufficient permissions. You need data:write scope to delete tasks.' 
          }] 
        };
      }

      const userContext = getUserContext(context);
      try {
        const result = await makeAuthenticatedRequest(`/api/tasks/${args.id}`, userContext?.accessToken, {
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

  // ============================================================
  // MEMBER MANAGEMENT TOOLS
  // ============================================================

  TOOLS.get_workspace_members.registeredTool = server.tool(
    TOOLS.get_workspace_members.name,
    TOOLS.get_workspace_members.description,
    {},
    async (_args: any, context: any) => {
      logger.info('👥 Invoked get_workspace_members tool');
      
      if (!validateUserScopes(context, 'get_workspace_members')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need organization:settings scope to view members.' 
          }] 
        };
      }

      const userContext = getUserContext(context);
      try {
        const members = await makeAuthenticatedRequest('/api/workspace/members', userContext?.accessToken);
        return { 
          content: [{ 
            type: 'text', 
            text: JSON.stringify(members, null, 2) 
          }] 
        };
      } catch (error) {
        return { 
          content: [{ 
            type: 'text', 
            text: `Error fetching workspace members: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

  TOOLS.create_workspace_member.registeredTool = server.tool(
    TOOLS.create_workspace_member.name,
    TOOLS.create_workspace_member.description,
    {
      email: z.string().email().describe('Email address of the new member'),
      firstName: z.string().optional().describe('First name of the new member'),
      lastName: z.string().optional().describe('Last name of the new member'),
      role: z.string().describe('Role to assign to the member'),
      sendInvitationEmail: z.boolean().optional().describe('Whether to send invitation email (default: true)')
    },
    async (args: any, context: any) => {
      logger.info('✉️ Invoked create_workspace_member tool', { email: args.email });
      
      if (!validateUserScopes(context, 'create_workspace_member')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need orgaization:settings scope to invite members.' 
          }] 
        };
      }

      const userContext = getUserContext(context);
      try {
        const memberData = {
          ...args,
          organization_id: userContext?.user?.organizationId
        };
        logger.info('📝 Inviting member with data:', { memberData });
        const member = await makeAuthenticatedRequest('/api/workspace/members', userContext?.accessToken, {
          method: 'POST',
          body: JSON.stringify(memberData)
        });
        return { 
          content: [{ 
            type: 'text', 
            text: JSON.stringify(member, null, 2) 
          }] 
        };
      } catch (error) {
        return { 
          content: [{ 
            type: 'text', 
            text: `Error inviting member: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

  TOOLS.delete_workspace_member.registeredTool = server.tool(
    TOOLS.delete_workspace_member.name,
    TOOLS.delete_workspace_member.description,
    {
      member_id: z.string().describe('Member ID to remove from workspace')
    },
    async (args: any, context: any) => {
      logger.info('🗑️ Invoked delete_workspace_member tool', { memberId: args.member_id });
      
      if (!validateUserScopes(context, 'delete_workspace_member')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need organization:settings scope to remove members.' 
          }] 
        };
      }

      const userContext = getUserContext(context);
      try {
        const result = await makeAuthenticatedRequest(`/api/workspace/members/${args.member_id}`, userContext?.accessToken, {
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
            text: `Error removing member: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

  TOOLS.resend_member_invite.registeredTool = server.tool(
    TOOLS.resend_member_invite.name,
    TOOLS.resend_member_invite.description,
    {
      organization_id: z.string().describe('Organization ID'),
      user_id: z.string().describe('User ID to resend invite for')
    },
    async (args: any, context: any) => {
      logger.info('✉️ Invoked resend_member_invite tool', { userId: args.user_id });
      
      if (!validateUserScopes(context, 'resend_member_invite')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need organization:settings scope to resend invites.' 
          }] 
        };
      }

      const userContext = getUserContext(context);
      try {
        const result = await makeAuthenticatedRequest('/api/workspace/members/resend-invite', userContext?.accessToken, {
          method: 'POST',
          body: JSON.stringify(args)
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
            text: `Error resending invite: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

    // At the very end, verify registration
  const toolsRegistered = Object.entries(TOOLS).map(([key, tool]) => ({
    name: key,
    registered: !!tool.registeredTool,
    scopes: tool.requiredScopes
  }));
  
  logger.info('📊 Tool registration summary:', {
    tools: toolsRegistered,
    successCount: toolsRegistered.filter(t => t.registered).length,
    failedCount: toolsRegistered.filter(t => !t.registered).length
  });


  logger.info('✅ All CoffeeDesk CRM tools registered successfully');
}