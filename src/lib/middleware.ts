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
    organizationId?: string;
  };
  accessToken?: string;
}

const EXPECTED_AUDIENCE = config.publicUrl;

export const WWWHeader = {
  HeaderKey: 'WWW-Authenticate',
  HeaderValue: `Bearer realm="OAuth", resource_metadata="${config.publicUrl}/.well-known/oauth-protected-resource"`
};

// Helper function to extract scopes from token payload
function extractScopes(tokenPayload: any): string[] {
  // Try different scope claim formats that Scalekit might use
  if (tokenPayload.scopes) {
    return Array.isArray(tokenPayload.scopes) 
      ? tokenPayload.scopes 
      : tokenPayload.scopes.split(' ');
  }
  
  if (tokenPayload.scope) {
    return tokenPayload.scope.split(' ');
  }
  
  // Check for permissions in custom claims
  if (tokenPayload.permissions) {
    return Array.isArray(tokenPayload.permissions)
      ? tokenPayload.permissions
      : tokenPayload.permissions.split(' ');
  }
  
  logger.info('[AUTH] No scopes found in token, using empty array');
  return [];
}

// Helper function to extract role from token payload
function extractRole(tokenPayload: any): string {
  // Check various possible role claim locations
  if (tokenPayload.role) {
    return tokenPayload.role;
  }
  
  if (tokenPayload['custom:role']) {
    return tokenPayload['custom:role'];
  }
  
  if (tokenPayload.roles && Array.isArray(tokenPayload.roles) && tokenPayload.roles.length > 0) {
    return tokenPayload.roles[0];
  }
  
  logger.info('[AUTH] No role found in token, defaulting to "user"');
  return 'user';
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
        // LOG 6: EXTRACT ALL CLAIMS FROM TOKEN
        // ============================================================
        const userId = (tokenPayload as any)?.sub;
        const userEmail = (tokenPayload as any)?.email;
        const organizationId = (tokenPayload as any)?.org_id || (tokenPayload as any)?.organization_id;
        const userRole = extractRole(tokenPayload);
        
        logger.info('[OK] Token validated successfully:', {
            userId,
            email: userEmail,
            orgId: organizationId,
            role: userRole
        });
        
        if (!userId) {
            throw new Error('No user ID found in token payload');
        }
        
        // ============================================================
        // LOG 7: EXTRACT SCOPES AND ROLE FROM TOKEN
        // ============================================================
        let enforcedScopes: string[];

        if (userRole === 'admin') {
            enforcedScopes = ['data:read', 'data:write', 'organization:settings'];
            logger.info('[AUTH] Admin role detected - granting all scopes');
        } else {
            enforcedScopes = ['data:read'];
            logger.info('[AUTH] Member role detected - granting read-only scope');
        }

        // Extract what scopes were in the token (for logging)
        // Extract what scopes were in the token (for logging)
        const tokenScopes = extractScopes(tokenPayload);
        logger.info('[AUTH] Scope enforcement:', {
            role: userRole,
            tokenScopes: tokenScopes,
            enforcedScopes: enforcedScopes
        });

        // ============================================================
        // LOG 8: SET AUTHENTICATED USER (NO CRM CALL NEEDED!)
        // ============================================================
        req.user = {
            id: userId,
            email: userEmail,
            scopes: enforcedScopes,
            role: userRole,
            organizationId: organizationId
        };

        logger.info('[SUCCESS] Authentication successful!', {
            userId: req.user.id,
            role: req.user.role,
            scopes: req.user.scopes,
            orgId: req.user.organizationId
        });
        
        next();
        
    } catch (err) {
        // ============================================================
        // LOG 9: ERROR HANDLING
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