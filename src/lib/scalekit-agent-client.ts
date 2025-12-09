import { logger } from './logger.js';
import { config } from '../config/config.js';

interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

/**
 * Get OAuth access token from Scalekit using client credentials
 * This token allows server-to-server calls to Scalekit APIs
 */
async function getScalekitAccessToken(): Promise<string> {
  try {
    logger.info('🔑 Getting Scalekit access token...');
    
    const response = await fetch(`${config.skEnvUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        grant_type: 'client_credentials',
        client_id: config.skClientId,
        client_secret: config.skClientSecret,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to get Scalekit token: ${response.status} - ${errorText}`);
    }

    const data: TokenResponse = await response.json();
    logger.info('✅ Got Scalekit access token');
    return data.access_token;
  } catch (error) {
    logger.error('❌ Failed to get Scalekit access token:', error);
    throw error;
  }
}

/**
 * Execute an Agent Actions tool via Scalekit API
 * 
 * @param organizationId - Scalekit organization ID (e.g., "org_123456")
 * @param connectionId - Connection ID from database (e.g., "conn_789")
 * @param toolName - Tool to execute (e.g., "chat.postMessage")
 * @param input - Tool-specific parameters
 */
export async function executeScalekitTool(
  organizationId: string,
  connectionId: string,
  toolName: string,
  input: Record<string, any>
): Promise<any> {
  try {
    // 1️⃣ Get access token from Scalekit
    const accessToken = await getScalekitAccessToken();

    // 2️⃣ Build Scalekit API endpoint
    const executeUrl = `${config.skEnvUrl}/api/v1/organizations/${organizationId}/connections/${connectionId}/execute`;

    logger.info('🚀 Executing Scalekit Agent Actions tool:', {
      organizationId,
      connectionId,
      toolName,
      url: executeUrl,
    });

    // 3️⃣ Call Scalekit API
    const response = await fetch(executeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        tool: toolName,
        input: input,
      }),
    });

    // 4️⃣ Handle response
    if (!response.ok) {
      const errorText = await response.text();
      logger.error('❌ Scalekit tool execution failed:', {
        status: response.status,
        error: errorText.substring(0, 500),
      });
      throw new Error(`Tool execution failed: ${response.status} - ${errorText}`);
    }

    const result = await response.json();
    logger.info('✅ Scalekit tool executed successfully');
    return result;

  } catch (error) {
    logger.error('Error executing Scalekit tool:', error);
    throw error;
  }
}

/**
 * Get connection ID from your Go backend database
 * 
 * @param organizationId - Organization UUID from user's JWT
 * @param provider - Provider name (slack, github, etc.)
 * @param accessToken - User's access token for backend auth
 */
export async function getConnectionId(
  organizationId: string,
  provider: string,
  accessToken?: string
): Promise<string> {
  const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:8080';
  
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    
    // Add user's auth token if available
    if (accessToken) {
      headers['Cookie'] = `auth_access_token=${accessToken}`;
    }

    const url = `${API_BASE_URL}/api/connections/${organizationId}/${provider}`;
    
    logger.info('🔍 Fetching connection ID from backend:', {
      organizationId,
      provider,
      url,
    });

    const response = await fetch(url, { headers });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to get connection: ${response.status} - ${errorText}`);
    }

    const data = await response.json();
    
    logger.info('✅ Connection found:', {
      connectionId: data.connection_id,
      provider: data.provider,
    });

    return data.connection_id;

  } catch (error) {
    logger.error(`Failed to get ${provider} connection ID:`, error);
    throw new Error(`${provider} is not connected. Please connect it first in the CoffeeDesk app.`);
  }
}