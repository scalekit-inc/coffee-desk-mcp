import { Router, Request, Response } from 'express';
import { config } from '../config/config.js';
import { logger } from './logger.js';
import { scalekit } from './scalekit.js'; 

export const oauthRouter = Router();

// ============================================================
// OAUTH DISCOVERY HANDLER
// ============================================================
export const oauthProtectedResourceHandler = (req: Request, res: Response) => {
    const metadata = JSON.parse(config.protectedResourceMetadata);
    res.setHeader('Content-Type', 'application/json');
    res.status(200).json(metadata);
};

// Discovery endpoint
oauthRouter.get('/.well-known/oauth-protected-resource', oauthProtectedResourceHandler);

// Health check
oauthRouter.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    server: config.serverName,
    version: config.serverVersion
  });
});

// Dynamic client registration
oauthRouter.post('/register', async (req, res) => {
  logger.info('📝 OAuth client registration request:', {
    clientName: req.body.client_name,
    redirectUris: req.body.redirect_uris,
    scope: req.body.scope
  });
  
  try {
    const response = {
      client_id: config.skClientId,
      client_secret: config.skClientSecret,
      client_name: req.body.client_name,
      redirect_uris: req.body.redirect_uris,
      grant_types: req.body.grant_types || ['authorization_code', 'refresh_token'],
      response_types: req.body.response_types || ['code'],
      token_endpoint_auth_method: req.body.token_endpoint_auth_method || 'client_secret_post',
      scope: req.body.scope || 'data:read data:write organization:settings'
    };
    
    logger.info('✅ Client registered successfully');
    res.json(response);
    
  } catch (error) {
    logger.error('❌ Client registration failed:', error);
    res.status(500).json({ 
      error: 'registration_failed',
      error_description: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// OAuth authorization endpoint
oauthRouter.get('/oauth/authorize', async (req, res) => {
  logger.info(' OAuth authorization request received:', {
    redirectUri: req.query.redirect_uri,
    state: req.query.state,
    scope: req.query.scope,
    clientId: req.query.client_id
  });
  
  try {
    // Parse scopes with new permission model
    const requestedScopes = (req.query.scope as string)?.split(' ') || [];
    const scopes = requestedScopes.length > 0 
      ? requestedScopes 
      : ['openid', 'profile', 'email', 'data:read', 'data:write','organization:settings'];
      logger.info('Requested scopes parsed as:', { scopes });
    
    
    logger.info('Building authorization URL with:', {
      redirectUri: req.query.redirect_uri,
      scopes: scopes,
      state: req.query.state
    });
    
    //Use shared Scalekit instance
    const authorizationUrl = scalekit.getAuthorizationUrl(
      req.query.redirect_uri as string,
      {
        state: req.query.state as string,
        scopes: scopes
      }
    );
    
    logger.info('Redirecting to Scalekit:', {
      url: authorizationUrl.toString().substring(0, 100) + '...'
    });
    
    res.redirect(authorizationUrl.toString());
    
  } catch (error) {
    logger.error('Authorization URL generation failed:', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    });
    
    res.status(500).json({ 
      error: 'authorization_failed',
      error_description: error instanceof Error ? error.message : 'Failed to generate authorization URL'
    });
  }
});

// OAuth token endpoint
oauthRouter.post('/oauth/token', async (req, res) => {
  logger.info('OAuth token request:', {
    grantType: req.body.grant_type,
    hasCode: !!req.body.code,
    hasRefreshToken: !!req.body.refresh_token,
    redirectUri: req.body.redirect_uri
  });
  
  try {
    const { grant_type, code, redirect_uri, refresh_token, client_id, client_secret } = req.body;
    
    if (grant_type === 'authorization_code') {
      logger.info('Exchanging authorization code for tokens...');
      
      // Call Scalekit's token endpoint directly
      const tokenResponse = await fetch(`${config.skEnvUrl}/oauth/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          code: code,
          redirect_uri: redirect_uri,
          client_id: client_id || config.skClientId,
          client_secret: client_secret || config.skClientSecret
        })
      });
      
      if (!tokenResponse.ok) {
        const errorData = await tokenResponse.json().catch(() => ({}));
        logger.error('Scalekit token exchange failed:', {
          status: tokenResponse.status,
          error: errorData
        });
        throw new Error(`Token exchange failed: ${tokenResponse.statusText} - ${JSON.stringify(errorData)}`);
      }
      
      const tokens = await tokenResponse.json();
      
      logger.info('Access token issued successfully:', {
        hasAccessToken: !!tokens.access_token,
        hasRefreshToken: !!tokens.refresh_token,
        expiresIn: tokens.expires_in
      });
      
      res.json(tokens);
      
    } else if (grant_type === 'refresh_token') {
      logger.info(' Refreshing access token...');
      
      // Call Scalekit's token endpoint directly
      const tokenResponse = await fetch(`${config.skEnvUrl}/oauth/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          grant_type: 'refresh_token',
          refresh_token: refresh_token,
          client_id: client_id || config.skClientId,
          client_secret: client_secret || config.skClientSecret
        })
      });
      
      if (!tokenResponse.ok) {
        const errorData = await tokenResponse.json().catch(() => ({}));
        logger.error('Scalekit token refresh failed:', {
          status: tokenResponse.status,
          error: errorData
        });
        throw new Error(`Token refresh failed: ${tokenResponse.statusText} - ${JSON.stringify(errorData)}`);
      }
      
      const tokens = await tokenResponse.json();
      
      logger.info('Token refreshed successfully:', {
        hasAccessToken: !!tokens.access_token,
        hasRefreshToken: !!tokens.refresh_token,
        expiresIn: tokens.expires_in
      });
      
      res.json(tokens);
      
    } else {
      logger.warn('Unsupported grant type:', { grant_type });
      res.status(400).json({ 
        error: 'unsupported_grant_type',
        error_description: `Grant type "${grant_type}" is not supported`
      });
    }
    
  } catch (error) {
    logger.error('Token generation failed:', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    });
    
    res.status(500).json({ 
      error: 'token_generation_failed',
      error_description: error instanceof Error ? error.message : 'Failed to exchange code for token'
    });
  }
});

// OAuth callback endpoint
oauthRouter.get('/oauth/callback', async (req, res) => {
  logger.info(' OAuth callback received:', {
    hasCode: !!req.query.code,
    state: req.query.state,
    error: req.query.error
  });
  
  if (req.query.error) {
    return res.status(400).send(`
      <html>
        <body style="font-family: system-ui; text-align: center; padding: 2rem;">
          <h1>Authentication Failed</h1>
          <p>Error: ${req.query.error}</p>
          <p>Description: ${req.query.error_description || 'Unknown error'}</p>
        </body>
      </html>
    `);
  }
  
  res.send(`
    <html>
      <head>
        <title>Authentication Successful</title>
        <style>
          body { 
            font-family: system-ui, -apple-system, sans-serif; 
            display: flex; 
            align-items: center; 
            justify-content: center; 
            height: 100vh; 
            margin: 0;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
          }
          .container {
            background: white;
            padding: 3rem;
            border-radius: 1rem;
            box-shadow: 0 20px 60px rgba(0,0,0,0.3);
            text-align: center;
          }
          h1 { color: #667eea; margin-bottom: 1rem; }
          p { color: #666; }
          .checkmark { font-size: 4rem; color: #10b981; margin-bottom: 1rem; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="checkmark">âœ“</div>
          <h1>Authentication Successful</h1>
          <p>You can now close this window and return to Claude.</p>
        </div>
        <script>
          setTimeout(() => window.close(), 2000);
        </script>
      </body>
    </html>
  `);
});

// MCP Server metadata endpoint (for Claude.ai discovery)
oauthRouter.get('/mcp-metadata', (req, res) => {
  logger.info('📋 MCP metadata request');
  
  res.json({
    name: "Coffeedesk Project Management MCP Server",
    version: config.serverVersion,
    description: "Enterprise Project Management Software with Scalekit OAuth authentication",
    capabilities: {
      tools: true,
      resources: false,
      prompts: false
    },
    authentication: {
      type: "oauth2",
      authorizationUrl: `${config.publicUrl}/oauth/authorize`,
      tokenUrl: `${config.publicUrl}/oauth/token`,
      registrationUrl: `${config.publicUrl}/register`,
      scopes: ["data:read", "data:write", "workspace:settings"]
    },
    discoveryUrl: `${config.publicUrl}/.well-known/oauth-protected-resource`
  });
});