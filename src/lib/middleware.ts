import { TokenValidationOptions } from '@scalekit-sdk/node';
import { NextFunction, Request, Response } from 'express';
import { config } from '../config/config.js';
import { TOOLS } from '../tools/index.js';
import { logger } from './logger.js';
import { scalekit } from './scalekit.js';
import { log } from 'console';
import { number } from 'zod';

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    scopes: string[];
    role: string;
  };
}

const EXPECTED_AUDIENCE = config.publicUrl;

// CRM API configuration
const CRM_BASE_URL = process.env.CRM_BASE_URL || '';
const API_SECRET_KEY = process.env.API_SECRET_KEY || '';

// Helper function to make authenticated requests to CRM API
async function makeCrmApiRequest(endpoint: string, options: RequestInit = {}) {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-API-Key': API_SECRET_KEY,
    };
    
    if (options.headers) {
      Object.assign(headers, options.headers);
    }

    const response = await fetch(`${CRM_BASE_URL}${endpoint}`, { 
      ...options, 
      headers 
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(`CRM API request failed: ${response.status} ${response.statusText} - ${errorData.error || 'Unknown error'}`);
    }

    var respObj = await response.json();

    log('CRM API request successful:', {
      endpoint,
      response: respObj
    });

    return respObj;
  } catch (error) {
    logger.error(`CRM API request failed for ${endpoint}:`, error);
    throw error;
  }
}

// Helper function to find user by ID using CRM API (with fullstack- prefix handling)
async function findUserById(userId: string) {
  try {
    // First, try to get all users from the CRM API
    const users = await makeCrmApiRequest('/api/users');
    
    // Log user lookup for demo
    logger.info('[CRM] User Lookup:', {
      searchingFor: userId,
      totalUsers: users.length,
    });
    
    // Try to find user with the exact ID first
    let user = users.find((u: any) => u.id === userId);
    
    // If not found and userId doesn't start with 'fullstack-', try with prefix
    if (!user && !userId.startsWith('fullstack-')) {
      user = users.find((u: any) => u.id === `fullstack-${userId}`);
      if (user) {
        logger.info('[OK] User found with fullstack- prefix');
      }
    }
    
    // If not found and userId starts with 'fullstack-', try without prefix
    if (!user && userId.startsWith('fullstack-')) {
      const cleanId = userId.replace('fullstack-', '');
      user = users.find((u: any) => u.id === cleanId);
      if (user) {
        logger.info('[OK] User found without fullstack- prefix');
      }
    }
    
    return user;
  } catch (error) {
    logger.error('Failed to fetch user from CRM API:', error);
    throw new Error('Failed to lookup user via CRM API');
  }
}

logger.info('[INIT] CRM API integration initialized');

export const WWWHeader = {
  HeaderKey: 'WWW-Authenticate',
  //if running locally use this header value:
  //HeaderValue: `Bearer realm="OAuth", resource_metadata="http://localhost:${config.port}/.well-known/oauth-protected-resource"`
  HeaderValue: `Bearer realm="OAuth", resource_metadata="${config.publicUrl}/.well-known/oauth-protected-resource"`
};

export async function authMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
        // ============================================================
        // LOG 1: INITIAL REQUEST
        // ============================================================
        logger.info('[AUTH] Auth check for:', { 
            method: req.method, 
            path: req.path,
            headers: {
                authorization: req.headers.authorization ? 'Bearer ***' : 'missing',
                origin: req.headers.origin,
                'content-type': req.headers['content-type']
            },
            body: req.body?.method || req.body,
            query: req.query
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
            logger.info('[OK] Public endpoint - no auth required', { 
                path: req.path,
                matchedPattern: publicPaths.find(p => req.path.startsWith(p))
            });
            return next();
        }
        
        // ============================================================
        // LOG 3: MCP PROTOCOL CHECK
        // ============================================================
        // Only initialize and ping are allowed without auth (per MCP spec)
        const unauthenticatedMcpMethods = ['initialize', 'ping'];
        if (req.method === 'POST' && req.body?.method && unauthenticatedMcpMethods.includes(req.body.method)) {
            logger.info('[OK] MCP protocol method - no auth required', {
                method: req.body.method,
                clientInfo: req.body.params?.clientInfo,
                protocolVersion: req.body.params?.protocolVersion
            });
            return next();
        }
        
        // For other MCP methods (tools/list, tools/call, etc), auth IS required
        if (req.method === 'POST' && req.body?.method) {
            logger.info('[AUTH] MCP method requires authentication', {
                method: req.body.method,
                hasAuthHeader: !!req.headers.authorization
            });
        }

        // ============================================================
        // LOG 4: TOKEN EXTRACTION
        // ============================================================
        const authHeader = req.headers['authorization'];
        logger.info('header list:', req.headers);
        logger.info('[AUTH] Extracting token from header:', {
            hasAuthHeader: !!authHeader,
            headerType: authHeader?.split(' ')[0],
            tokenLength: authHeader?.split(' ')[1]?.length
        });
        
        const token = authHeader?.startsWith('Bearer ') ? authHeader.split('Bearer ')[1]?.trim() : null;

        if (!token) {
            logger.warn('[ERROR] Missing Bearer token', { 
                path: req.path, 
                method: req.method,
                authHeader: authHeader ? 'present but invalid format' : 'missing'
            });
            throw new Error('Missing or invalid Bearer token');
        }

        // ============================================================
        // LOG 5: TOKEN VALIDATION
        // ============================================================
        logger.info('[AUTH] Validating JWT Token...', {
            tokenPrefix: token.substring(0, 20) + '...',
            token: token,  // remove this later for security
            tokenLength: token.length
        });

        let validateTokenOptions: TokenValidationOptions = { 
            audience: [EXPECTED_AUDIENCE] 
        };
        
        logger.info('[AUTH] Token validation config:', {
            expectedAudience: EXPECTED_AUDIENCE,
            scalekitEnvironmentUrl: config.scalekitEnvironmentUrl
        });
        
        const tokenPayload = await scalekit.validateToken(token, validateTokenOptions);
        
        // ============================================================
        // LOG 6: TOKEN PAYLOAD
        // ============================================================
        const userId = (tokenPayload as any)?.sub;
        const userEmail = (tokenPayload as any)?.email;
        const tokenScopes = (tokenPayload as any)?.scopes || (tokenPayload as any)?.scope?.split(' ') || [];
        
        logger.info('[OK] Token validated successfully:', {
            userId: userId,
            email: userEmail,
            scopes: tokenScopes,
            issuer: (tokenPayload as any)?.iss?.replace('https://', '').split('.')[0] + '.scalekit.*',
            fullPayload: tokenPayload
        });
        
        // ============================================================
        // LOG 7: USER LOOKUP
        // ============================================================
        logger.info('[CRM] Looking up user in CRM database...', {
            searchingForUserId: userId,
            crmBaseUrl: CRM_BASE_URL
        });
        
        if (!userId) {
            throw new Error('No user ID found in token payload');
        }
        
        const userData = await findUserById(userId);
        
        // ============================================================
        // LOG 8: USER FOUND OR NOT FOUND
        // ============================================================
        if (!userData) {
            logger.error('[ERROR] User not found in CRM database:', {
                userId: userId,
                email: userEmail,
                attemptedLookup: {
                    exact: userId,
                    withPrefix: `fullstack-${userId}`,
                    withoutPrefix: userId.replace('fullstack-', '')
                }
            });
            throw new Error(`User not found via CRM API. Searched for user ID: ${userId}`);
        }
        
        logger.info('[OK] User found in CRM:', {
            id: userData.id,
            name: userData.name,
            email: userData.email,
            role: userData.role,
            rawScopes: userData.scopes
        });

        // ============================================================
        // LOG 9: SCOPE PARSING
        // ============================================================
        let dbScopes: string[] = [];
        try {
            if (typeof userData.scopes === 'string') {
                dbScopes = JSON.parse(userData.scopes);
                logger.info('[SCOPES] Parsed scopes from string:', { dbScopes });
            } else if (Array.isArray(userData.scopes)) {
                dbScopes = userData.scopes;
                logger.info('[SCOPES] Using scopes array directly:', { dbScopes });
            }
        } catch (error) {
            logger.error('[ERROR] Failed to parse user scopes from CRM API response', {
                rawScopes: userData.scopes,
                type: typeof userData.scopes,
                error: error instanceof Error ? error.message : String(error)
            });
            dbScopes = [];
        }

        // ============================================================
        // LOG 10: SCOPE INTERSECTION
        // ============================================================
        const effectiveScopes = tokenScopes.filter((scope: string) => dbScopes.includes(scope));
        const blockedScopes = tokenScopes.filter((scope: string) => !dbScopes.includes(scope));
        
        logger.info('[SCOPES] Scope calculation complete:', {
            tokenScopes: tokenScopes,
            crmScopes: dbScopes,
            effectiveScopes: effectiveScopes,
            blockedScopes: blockedScopes,
            hasAnyScopes: effectiveScopes.length > 0
        });

        if (blockedScopes.length > 0) {
            logger.warn('[WARNING] Some scopes restricted by CRM permissions:', {
                blockedScopes: blockedScopes,
                reason: 'Not present in CRM user permissions'
            });
        }

        // ============================================================
        // LOG 11: FINAL AUTH SUCCESS
        // ============================================================
        req.user = {
            id: userData.id,
            email: userData.email,
            scopes: effectiveScopes,
            role: userData.role
        };

        logger.info('[SUCCESS] Authentication successful!', {
            userId: req.user.id,
            userEmail: req.user.email,
            role: req.user.role,
            permissions: req.user.scopes,
            requestPath: req.path,
            requestMethod: req.method
        });
        
        next();
        
    } catch (err) {
        // ============================================================
        // LOG 12: ERROR DETAILS
        // ============================================================
        logger.error('[ERROR] Authentication failed:', { 
            error: err instanceof Error ? err.message : String(err),
            stack: err instanceof Error ? err.stack : undefined,
            path: req.path,
            method: req.method,
            origin: req.headers.origin,
            hasAuthHeader: !!req.headers.authorization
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