// tools/connections.ts
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { logger } from '../lib/logger.js';
import { TOOLS } from './index.js';
import { validateToolScopes } from '../lib/middleware.js';
import { userContextStore } from '../lib/transport.js';
import { executeScalekitTool, getConnectionId } from '../lib/scalekit-agent-client.js';

/**
 * Get user context from global store
 */
function getUserContext(context: any) {
  const sessions = Array.from(userContextStore.entries());
  if (sessions.length > 0) {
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
 * Validate user has required scopes for tool
 */
function validateUserScopes(context: any, toolName: keyof typeof TOOLS): boolean {
  const userContext = getUserContext(context);
  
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
 * Get organization ID from user context
 */

/**
 * Register all Agent Actions / Integration tools
 */
export function registerConnectionTools(server: McpServer) {
  
  // ============================================================
  // SLACK TOOLS
  // ============================================================
  
  TOOLS.send_slack_message.registeredTool = server.tool(
    TOOLS.send_slack_message.name,
    TOOLS.send_slack_message.description,
    {
      message: z.string().describe('Message text to send')
    },
    async (args: any, context: any) => {
      logger.info('💬 Invoked send_slack_message tool', { 
        channel: args.channel,
        messageLength: args.message.length 
      });
      
      // 1️⃣ Validate scopes
      if (!validateUserScopes(context, 'send_slack_message')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need integrations:write scope.' 
          }] 
        };
      }
      // 2️⃣ Get user context and org ID
      const userContext = getUserContext(context);
      const params : any = {
        channel: 'all-coffeedesk',
        text: args.message
      };

      try {
        // 4️⃣ Execute via Scalekit directly
        logger.info('📤 Sending Slack message via Scalekit...');
        const result = await executeScalekitTool(
          userContext?.user.id,
          'slack_send_message',
          params
        );

        return { 
          content: [{ 
            type: 'text', 
            text: `✅ Message sent to ${args.channel}!\n\nTimestamp: ${result.ts || 'N/A'}` 
          }] 
        };
      } catch (error) {
        logger.error('Error sending Slack message:', error);
        return { 
          content: [{ 
            type: 'text', 
            text: `Error: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );

  // ============================================================
  // GITHUB TOOLS
  // ============================================================
  
  TOOLS.create_github_issue.registeredTool = server.tool(
    TOOLS.create_github_issue.name,
    TOOLS.create_github_issue.description,
    {
      title: z.string().describe('Issue title'),
      body: z.string().optional().describe('Issue description'),
    },
    async (args: any, context: any) => {
      logger.info('🐛 Invoked create_github_issue tool', { 
        repo: `${args.owner}/${args.repo}`,
        title: args.title 
      });
      
      if (!validateUserScopes(context, 'create_github_issue')) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Insufficient permissions. You need integrations:write scope.' 
          }] 
        };
      }

      const userContext = getUserContext(context);;

      try {
        const params: any = {
          owner: 'HashirrLukmahn',
          repo: 'test',
          title: args.title,
        };
        
        if (args.body) params.body = args.body;
        // if (args.labels?.length) params.labels = args.labels;
        // if (args.assignees?.length) params.assignees = args.assignees;

        logger.info(`📝 Creating GitHub issue in ${args.owner}/${args.repo}...`);
        const result = await executeScalekitTool(
          userContext?.user.id,
          'github_issue_create',
          params
        );

        return { 
          content: [{ 
            type: 'text', 
            text: `✅ GitHub issue created!\n\n`
                //   `Title: ${result.title}\n` +
                //   `URL: ${result.html_url}\n` +
                //   `Number: #${result.number}` 
          }] 
        };
      } catch (error) {
        return { 
          content: [{ 
            type: 'text', 
            text: `Error: ${error instanceof Error ? error.message : String(error)}` 
          }] 
        };
      }
    }
  );
}