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
function getOrganizationId(context: any): string | null {
  const userContext = getUserContext(context);
  
  // Get org ID from user context (should be in JWT token)
  const orgId = userContext?.user?.organizationId;
  
  if (!orgId) {
    logger.error('❌ No organization ID in user context!', {
      user: userContext?.user
    });
  }
  
  return orgId || null;
}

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
      //channel: z.string().describe('Slack channel name (e.g., "general") or channel ID (e.g., "C01234567")'),
      message: z.string().describe('Message text to send'),
      //thread_ts: z.string().optional().describe('Thread timestamp to reply to (optional)')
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
      const organizationId = getOrganizationId(context);
      
      if (!organizationId) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Could not determine organization ID. Please ensure you are authenticated.' 
          }] 
        };
      }

      try {
        // 3️⃣ Get Slack connection ID from Go backend
        logger.info('🔍 Getting Slack connection for org:', organizationId);

        // 4️⃣ Execute via Scalekit directly
        logger.info('📤 Sending Slack message via Scalekit...');
        const result = await executeScalekitTool(
          userContext?.user.id,
          'slack_send_message',
          {
            channel: '#all-coffeedesk',
            text: args.message,
            //...(args.thread_ts && { thread_ts: args.thread_ts })
          }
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

//   TOOLS.list_slack_channels.registeredTool = server.tool(
//     TOOLS.list_slack_channels.name,
//     TOOLS.list_slack_channels.description,
//     {},
//     async (_args: any, context: any) => {
//       logger.info('📋 Invoked list_slack_channels tool');
      
//       if (!validateUserScopes(context, 'list_slack_channels')) {
//         return { 
//           content: [{ 
//             type: 'text', 
//             text: 'Error: Insufficient permissions. You need integrations:read scope.' 
//           }] 
//         };
//       }

//       const userContext = getUserContext(context);
//       const organizationId = getOrganizationId(context);
      
//       if (!organizationId) {
//         return { 
//           content: [{ 
//             type: 'text', 
//             text: 'Error: Could not determine organization ID.' 
//           }] 
//         };
//       }

//       try {
//         const connectionId = await getConnectionId(
//           organizationId,
//           'slack',
//           userContext?.accessToken
//         );

//         const result = await executeScalekitTool(
//           userContext?.user.id,
//           'conversations.list',
//           {
//             exclude_archived: true,
//             limit: 100
//           }
//         );

//         // Format nicely
//         const channels = result.channels || [];
//         const channelList = channels
//           .map((ch: any) => `• #${ch.name} (${ch.id})${ch.is_private ? ' 🔒' : ''}`)
//           .join('\n');

//         return { 
//           content: [{ 
//             type: 'text', 
//             text: `📋 Slack Channels (${channels.length}):\n\n${channelList || 'No channels found'}` 
//           }] 
//         };
//       } catch (error) {
//         return { 
//           content: [{ 
//             type: 'text', 
//             text: `Error: ${error instanceof Error ? error.message : String(error)}` 
//           }] 
//         };
//       }
//     }
//   );

  // ============================================================
  // GITHUB TOOLS
  // ============================================================
  
  TOOLS.create_github_issue.registeredTool = server.tool(
    TOOLS.create_github_issue.name,
    TOOLS.create_github_issue.description,
    {
      //owner: z.string().describe('Repository owner (username or org)'),
      //repo: z.string().describe('Repository name'),
      title: z.string().describe('Issue title'),
      body: z.string().optional().describe('Issue description'),
    //   labels: z.array(z.string()).optional().describe('Labels to add'),
    //   assignees: z.array(z.string()).optional().describe('GitHub usernames to assign')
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

      const userContext = getUserContext(context);
      const organizationId = getOrganizationId(context);
      
      if (!organizationId) {
        return { 
          content: [{ 
            type: 'text', 
            text: 'Error: Could not determine organization ID.' 
          }] 
        };
      }

      try {
        const connectionId = await getConnectionId(
          organizationId,
          'github',
          userContext?.accessToken
        );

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

//   TOOLS.list_github_repos.registeredTool = server.tool(
//     TOOLS.list_github_repos.name,
//     TOOLS.list_github_repos.description,
//     {},
//     async (_args: any, context: any) => {
//       logger.info('📚 Invoked list_github_repos tool');
      
//       if (!validateUserScopes(context, 'list_github_repos')) {
//         return { 
//           content: [{ 
//             type: 'text', 
//             text: 'Error: Insufficient permissions. You need integrations:read scope.' 
//           }] 
//         };
//       }

//       const userContext = getUserContext(context);
//       const organizationId = getOrganizationId(context);
      
//       if (!organizationId) {
//         return { 
//           content: [{ 
//             type: 'text', 
//             text: 'Error: Could not determine organization ID.' 
//           }] 
//         };
//       }

//       try {
//         const connectionId = await getConnectionId(
//           organizationId,
//           'github',
//           userContext?.accessToken
//         );

//         const result = await executeScalekitTool(
//           userContext?.user.id,
//           'repos.listForAuthenticatedUser',
//           { per_page: 50 }
//         );

//         const repos = result || [];
//         const repoList = repos
//           .slice(0, 20) // Show only first 20
//           .map((repo: any) => `• ${repo.full_name}${repo.private ? ' 🔒' : ''} - ${repo.description || 'No description'}`)
//           .join('\n');

//         return { 
//           content: [{ 
//             type: 'text', 
//             text: `📚 GitHub Repositories (showing ${Math.min(repos.length, 20)} of ${repos.length}):\n\n${repoList || 'No repositories found'}` 
//           }] 
//         };
//       } catch (error) {
//         return { 
//           content: [{ 
//             type: 'text', 
//             text: `Error: ${error instanceof Error ? error.message : String(error)}` 
//           }] 
//         };
//       }
//     }
//   );

//   logger.info('✅ All Agent Actions tools registered'); 
}