import { TokenValidationOptions } from '@scalekit-sdk/node';
import { NextFunction, Request, Response } from 'express';
import { config } from '../config/config.js';
import { logger } from './logger.js';
import { scalekit } from './scalekit.js';

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    scopes: string[];
    role: string;
  };
}

const EXPECTED_AUDIENCE = config.publicUrl;

// CoffeeDesk CRM configuration
const CRM_BASE_URL = process.env.CRM_BASE_URL || '';

export const WWWHeader = {
  HeaderKey: 'WWW-Authenticate',
  HeaderValue: `Bearer realm="OAuth", resource_metadata="${config.publicUrl}/.well-known/oauth-protected-resource"`
};

// Helper function to make authenticated requests to CoffeeDesk CRM
async function makeCrmApiRequest(endpoint: string, accessToken?: string, options: RequestInit = {}) {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    
    logger.info('[CRM] Preparing API request:', { accessToken: !!accessToken, endpoint });

    // Add access token as cookie if provided
    if (accessToken) {
      headers['Cookie'] = `auth_access_token=${accessToken};auth_refresh_token=${accessToken}`;
    }
    
    if (options.headers) {
      Object.assign(headers, options.headers);
    }

    const url = `${CRM_BASE_URL}${endpoint}`;
    logger.info('[CRM] Making request:', { url, method: options.method || 'GET' });

    const response = await fetch(url, { 
      ...options, 
      headers 
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger.error('[CRM] API request failed:', {
        status: response.status,
        statusText: response.statusText,
        url,
        errorBody: errorText.substring(0, 200)
      });
      
      // Try to parse as JSON, but if it fails (HTML error page), throw with status
      try {
        const errorData = JSON.parse(errorText);
        throw new Error(`CRM API error: ${response.status} - ${errorData.error || 'Unknown error'}`);
      } catch {
        throw new Error(`CRM API error: ${response.status} ${response.statusText}`);
      }
    }

    const respObj = await response.json();
    logger.info('[CRM] Request successful:', {
      endpoint,
      responseKeys: Object.keys(respObj)
    });

    return respObj;
  } catch (error) {
    logger.error(`[CRM] Request failed for ${endpoint}:`, error);
    throw error;
  }
}

// Helper function to get current user session from CRM
async function getUserSession(accessToken: string) {
  try {
    logger.info('[CRM] Fetching user session...');
    
    const sessionData = await makeCrmApiRequest('/session', accessToken);
    
    if (!sessionData || !sessionData.user) {
      throw new Error('No user data in session response');
    }
    
    logger.info('[CRM] Session user found:', {
      id: sessionData.user.id,
      email: sessionData.user.email
    });
    
    return sessionData.user;
    
  } catch (error) {
    logger.error('[CRM] Failed to fetch user session:', error);
    throw new Error(`Failed to get user session from CoffeeDesk: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

// Helper function to extract user role and scopes from CRM user data
function extractUserPermissions(userData: any) {
  // Extract role from memberships (first active membership)
  let role = 'user'; // default role
  let scopes: string[] = [];
  
  if (userData.memberships && userData.memberships.length > 0) {
    const activeMembership = userData.memberships.find(
      (m: any) => m.membership_status === 'ACTIVE'
    ) || userData.memberships[0];
    
    if (activeMembership && activeMembership.roles && activeMembership.roles.length > 0) {
      role = activeMembership.roles[0].name || 'user';
      
      // Extract scopes from role permissions if available
      if (activeMembership.roles[0].permissions) {
        scopes = activeMembership.roles[0].permissions.map((p: any) => p.name);
      }
    }
  }
  
  logger.info('[CRM] Extracted permissions:', {
    role,
    scopes,
    memberships: userData.memberships?.length || 0
  });
  
  return { role, scopes };
}

export async function authMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
        // ============================================================
        // LOG 1: INITIAL REQUEST
        // ============================================================
        logger.info('[AUTH] Auth check for:', { 
            method: req.method, 
            path: req.path,
            hasAuthHeader: !!req.headers.authorization
        });
        
        // ============================================================
        // LOG 2: PUBLIC PATH CHECK
        // ============================================================
        const publicPaths = [
            '/.well-known',
            '/register',
            '/oauth',
            '/health'
        ];
        
        const isPublicPath = publicPaths.some(path => req.path.startsWith(path));
        if (isPublicPath) {
            logger.info('[OK] Public endpoint - no auth required', { path: req.path });
            return next();
        }
        
        // ============================================================
        // LOG 3: MCP PROTOCOL CHECK
        // ============================================================
        const unauthenticatedMcpMethods = ['initialize', 'ping'];
        if (req.method === 'POST' && req.body?.method && unauthenticatedMcpMethods.includes(req.body.method)) {
            logger.info('[OK] MCP protocol method - no auth required', {
                method: req.body.method
            });
            return next();
        }

        // ============================================================
        // LOG 4: TOKEN EXTRACTION
        // ============================================================
        const authHeader = req.headers['authorization'];
        const token = authHeader?.startsWith('Bearer') ? authHeader.split('Bearer ')[1]?.trim() : null;

        if (!token) {
            logger.warn('[ERROR] Missing Bearer token', { path: req.path });
            throw new Error('Missing or invalid Bearer token');
        }

        // ============================================================
        // LOG 5: TOKEN VALIDATION WITH SCALEKIT
        // ============================================================
        logger.info('[AUTH] Validating JWT Token with Scalekit...');

        const validateTokenOptions: TokenValidationOptions = { 
            audience: [EXPECTED_AUDIENCE] 
        };
        
        const tokenPayload = await scalekit.validateToken(token, validateTokenOptions);
        
        // ============================================================
        // LOG 6: EXTRACT TOKEN PAYLOAD
        // ============================================================
        const userId = (tokenPayload as any)?.sub;
        const userEmail = (tokenPayload as any)?.email;
        const tokenScopes = (tokenPayload as any)?.scopes || (tokenPayload as any)?.scope?.split(' ') || [];
        
        logger.info('[OK] Token validated successfully:', {
            userId,
            email: userEmail,
            tokenScopes
        });
        
        if (!userId) {
            throw new Error('No user ID found in token payload');
        }
        
        // ============================================================
        // LOG 7: FETCH USER SESSION FROM CRM
        // ============================================================
        logger.info('[CRM] Fetching user session from CoffeeDesk CRM...');
        
        const userData = await getUserSession(token);
        
        if (!userData) {
            logger.error('[ERROR] No user data in session:', { userId, email: userEmail });
            throw new Error(`User session not found in CRM. User ID: ${userId}`);
        }
        
        logger.info('[OK] User session found:', {
            id: userData.id,
            email: userData.email
        });

        // ============================================================
        // LOG 8: EXTRACT PERMISSIONS FROM CRM USER DATA
        // ============================================================
        const { role, scopes: crmScopes } = extractUserPermissions(userData);

        // ============================================================
        // LOG 9: SCOPE INTERSECTION
        // ============================================================
        // Use CRM scopes as the authoritative source
        const effectiveScopes = crmScopes.length > 0 ? crmScopes : tokenScopes;
        
        logger.info('[SCOPES] Scope calculation complete:', {
            tokenScopes,
            crmScopes,
            effectiveScopes,
            role
        });

        // ============================================================
        // LOG 10: SET AUTHENTICATED USER
        // ============================================================
        req.user = {
            id: userData.id,
            email: userData.email || userEmail,
            scopes: effectiveScopes,
            role: role
        };

        logger.info('[SUCCESS] Authentication successful!', {
            userId: req.user.id,
            role: req.user.role,
            permissions: req.user.scopes.length
        });
        
        next();
        
    } catch (err) {
        // ============================================================
        // LOG 11: ERROR HANDLING
        // ============================================================
        logger.error('[ERROR] Authentication failed:', { 
            error: err instanceof Error ? err.message : String(err),
            path: req.path,
            method: req.method
        });
        
        const origin = req.headers.origin || '*';
        return res
            .status(401)
            .set('Access-Control-Allow-Origin', origin)
            .set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
            .set('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept, Origin, X-Requested-With')
            .set('Access-Control-Expose-Headers', 'WWW-Authenticate')
            .set('Access-Control-Allow-Credentials', 'false')
            .set(WWWHeader.HeaderKey, WWWHeader.HeaderValue)
            .json({ 
                error: 'unauthorized',
                error_description: err instanceof Error ? err.message : 'Invalid or missing Bearer token'
            });
    }
}

// Helper function to validate tool-level scopes
export function validateToolScopes(userScopes: string[], requiredScopes: string[]): boolean {
    if (!requiredScopes || requiredScopes.length === 0) {
        return true; // No scopes required
    }
    
    // Check if user has at least one of the required scopes
    return requiredScopes.some(scope => userScopes.includes(scope));
}