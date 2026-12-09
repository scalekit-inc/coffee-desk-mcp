# CoffeeDesk CRM MCP Server

A Model Context Protocol (MCP) server that provides secure, OAuth 2.0-authenticated access to the CoffeeDesk CRM API. This server enables AI assistants like Claude to interact with your CRM data through a standardized, secure interface.

## Features

- **OAuth 2.0 Authentication** via Scalekit
- **Scope-based Access Control** (crm:read, crm:write, crm:admin)
- **Multi-tenant Support** with organization-level data isolation
- **Comprehensive CRM Tools**:
  - Lead Management (CRUD operations)
  - Task Management (CRUD operations)
  - User Management (read operations)
  - Activity Tracking (read and create)
  - Note Management (CRUD operations)
- **Dynamic Client Registration** for easy setup
- **Token Auto-refresh** for seamless authentication

## Prerequisites

Before you begin, ensure you have:

- **Node.js** 18.0.0 or higher
- **npm** or **yarn** package manager
- **Scalekit Account** (sign up at [app.scalekit.com](https://app.scalekit.com))
- **CoffeeDesk CRM API** running and accessible
- **(Optional) ngrok** for local development with public URL

## Quick Start

### 1. Clone and Install

```bash
git clone https://github.com/scalekit-inc/coffee-desk-mcp.git
cd coffee-desk-mcp

# Install dependencies
npm install
```

### 2. Configure Environment Variables

```bash
# Copy the example environment file
cp .env.example .env

# Edit .env with your actual values
nano .env
```

Required environment variables:

```env
# Scalekit Configuration
SCALEKIT_ENVIRONMENT_URL=https://your-environment.scalekit.com
SCALEKIT_CLIENT_ID=skc_your_client_id_here
SCALEKIT_CLIENT_SECRET=sks_your_client_secret_here

# Server Configuration
PORT=3002
PUBLIC_URL=http://localhost:3002

# CRM API Configuration
CRM_BASE_URL=https://your-crm-api.run.app
API_SECRET_KEY=your_crm_api_secret_key_here
```

### 3. Set Up Scalekit Application

1. **Create an Application** in your Scalekit dashboard
2. **Configure Redirect URLs**:
   - Add `http://localhost:3002/oauth/callback` for local development
   - Add your production callback URL when deploying
3. **Copy Credentials** from the Scalekit dashboard to your `.env` file
4. **Configure Scopes**: Ensure your Scalekit app supports these scopes:
   - `openid`
   - `profile`
   - `email`
   - `crm:read`
   - `crm:write`
   - `crm:admin`

### 4. Build and Run

```bash
# Development mode with hot reload
npm run dev

# Build for production
npm run build

# Run production build
npm start
```

The server will start on the configured port (default: 3002).

## Project Structure

```
coffeedesk-crm-mcp/
├── src/
│   ├── server.ts           # Main server entry point
│   ├── config/
│   │   └── config.ts       # Configuration management
│   ├── lib/
│   │   ├── auth.ts         # OAuth routes and handlers
│   │   ├── logger.ts       # Logging configuration
│   │   ├── middleware.ts   # Authentication middleware
│   │   ├── scalekit.ts     # Scalekit SDK initialization
│   │   └── transport.ts    # MCP transport layer
│   └── tools/
│       ├── index.ts        # Tool definitions and registry
│       └── crm.ts          # CRM tool implementations
├── dist/                   # Compiled JavaScript (generated)
├── package.json            # Project dependencies
├── tsconfig.json          # TypeScript configuration
├── .env.example           # Environment variables template
└── README.md              # This file
```

## Available MCP Tools

### Lead Management

- **`get_leads`** - Retrieve all leads (requires `crm:read`)
- **`get_lead`** - Get a specific lead by ID (requires `crm:read`)
- **`create_lead`** - Create a new lead (requires `crm:write`)
- **`update_lead`** - Update an existing lead (requires `crm:write`)
- **`delete_lead`** - Delete a lead (requires `crm:write`)

### Task Management

- **`get_tasks`** - Retrieve all tasks (requires `crm:read`)
- **`get_task`** - Get a specific task by ID (requires `crm:read`)
- **`create_task`** - Create a new task (requires `crm:write`)
- **`update_task`** - Update an existing task (requires `crm:write`)
- **`delete_task`** - Delete a task (requires `crm:write`)

### User Management

- **`get_users`** - Retrieve all users (requires `crm:read`)

### Activity Management

- **`get_activities`** - Retrieve all activities (requires `crm:read`)
- **`get_recent_activities`** - Get recent activities (requires `crm:read`)
- **`create_activity`** - Create a new activity (requires `crm:write`)

### Note Management

- **`get_notes`** - Retrieve all notes (requires `crm:read`)
- **`get_notes_for_lead`** - Get notes for a specific lead (requires `crm:read`)
- **`create_note`** - Create a new note (requires `crm:write`)
- **`update_note`** - Update an existing note (requires `crm:write`)
- **`delete_note`** - Delete a note (requires `crm:write`)

## Using with Claude Desktop

### 1. Configure Claude Desktop

Add this server to your Claude Desktop configuration:

**macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
**Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "coffeedesk-crm": {
      "url": "http://localhost:3002",
      "oauth": {
        "type": "oauth2",
        "authorizationUrl": "http://localhost:3002/oauth/authorize",
        "tokenUrl": "http://localhost:3002/oauth/token",
        "registrationUrl": "http://localhost:3002/register",
        "scope": "openid profile email crm:read crm:write"
      }
    }
  }
}
```

### 2. Restart Claude Desktop

After adding the configuration, restart Claude Desktop to load the new MCP server.

### 3. Authenticate

When you first use a CRM tool, Claude will:
1. Open a browser window for Scalekit authentication
2. Ask you to sign in with your organization
3. Request permission for the specified scopes
4. Return you to Claude with an access token

## API Endpoints

### OAuth & Discovery

- **GET** `/.well-known/oauth-protected-resource` - OAuth discovery endpoint
- **POST** `/register` - Dynamic client registration
- **GET** `/oauth/authorize` - Start OAuth authorization flow
- **POST** `/oauth/token` - Exchange code for access token
- **GET** `/oauth/callback` - OAuth callback handler
- **GET** `/health` - Health check endpoint
- **GET** `/mcp-metadata` - MCP server metadata

### MCP Protocol

- **POST** `/` - Main MCP protocol endpoint (requires authentication)

## Authentication Flow

```
┌─────────────┐
│   Claude    │
│   Desktop   │
└──────┬──────┘
       │
       │ 1. Request Tool
       ▼
┌─────────────────────┐
│   MCP Server        │
│ (This Application)  │
└──────┬──────────────┘
       │
       │ 2. Redirect to Authorization
       ▼
┌─────────────────────┐
│    Scalekit         │
│  Authorization      │
└──────┬──────────────┘
       │
       │ 3. User Authenticates
       ▼
┌─────────────────────┐
│   Organization      │
│   Identity Provider │
└──────┬──────────────┘
       │
       │ 4. Return with Code
       ▼
┌─────────────────────┐
│   MCP Server        │
└──────┬──────────────┘
       │
       │ 5. Exchange Code for Token
       ▼
┌─────────────────────┐
│    Scalekit         │
└──────┬──────────────┘
       │
       │ 6. Return Access Token
       ▼
┌─────────────────────┐
│   MCP Server        │
│ (Validates Token &  │
│  Extracts User Info)│
└──────┬──────────────┘
       │
       │ 7. Make API Request
       ▼
┌─────────────────────┐
│   CRM API           │
└─────────────────────┘
```

## Scope-Based Access Control

The server implements fine-grained access control using OAuth scopes:

### Available Scopes

- **`openid`** - OpenID Connect authentication
- **`profile`** - User profile information
- **`email`** - User email address
- **`crm:read`** - Read access to CRM data
- **`crm:write`** - Create, update, and delete CRM data
- **`crm:admin`** - Administrative access (future use)

### Scope Validation

Each tool requires specific scopes. For example:
- Reading leads requires `crm:read`
- Creating a lead requires `crm:write`
- Deleting a lead requires `crm:write`

The server validates both:
1. **Token Scopes** - Scopes granted by Scalekit
2. **User Permissions** - Scopes assigned to the user in the CRM database

Only the intersection of these scopes is allowed, ensuring proper access control.

## Development Tips

### Running with ngrok

For local development with public URL access:

```bash
# Start ngrok
ngrok http 3002

# Update .env with ngrok URL
PUBLIC_URL=https://your-ngrok-url.ngrok-free.app

# Restart the server
npm run dev
```

Don't forget to update the redirect URLs in your Scalekit application!

### Logging

The server uses Winston for structured logging. Log levels:
- **error** - Critical errors
- **warn** - Warnings and potential issues
- **info** - General information (default)
- **debug** - Detailed debugging information

Change the log level in `.env`:
```env
LOG_LEVEL=debug
```

### Hot Reload

During development, use `npm run dev` for automatic TypeScript compilation and hot reload on file changes.

## Troubleshooting

### Authentication Errors

**Problem**: "Missing or invalid Bearer token"
- **Solution**: Ensure the `Authorization: Bearer <token>` header is included in all requests to the MCP endpoint

**Problem**: "Token validation failed"
- **Solution**: 
  - Verify Scalekit credentials are correct in `.env`
  - Check that the token audience matches `PUBLIC_URL`
  - Ensure the token hasn't expired

### Tool Execution Errors

**Problem**: "Insufficient permissions"
- **Solution**: 
  - Check that the user has the required scopes in the CRM database
  - Verify the Scalekit token includes the necessary scopes
  - Review the tool's scope requirements

**Problem**: "User not found via CRM API"
- **Solution**:
  - Ensure the user exists in the CRM database
  - Check the `user_id` format (may need `fullstack-` prefix)
  - Verify CRM API is accessible and `API_SECRET_KEY` is correct

### Connection Issues

**Problem**: "CRM API request failed"
- **Solution**:
  - Verify `CRM_BASE_URL` is correct and accessible
  - Check `API_SECRET_KEY` is valid
  - Ensure the CRM API is running

**Problem**: "Cannot connect to Scalekit"
- **Solution**:
  - Verify `SCALEKIT_ENVIRONMENT_URL` is correct
  - Check internet connectivity
  - Ensure Scalekit service is operational

## Security Best Practices

1. **Never commit `.env` file** - Keep credentials secure
2. **Use HTTPS in production** - Protect token transmission
3. **Rotate secrets regularly** - Update API keys and client secrets
4. **Implement rate limiting** - Prevent abuse (add middleware)
5. **Monitor logs** - Watch for suspicious activity
6. **Use minimal scopes** - Request only what you need
7. **Validate all inputs** - Sanitize user-provided data

## Production Deployment

### Checklist

- [ ] Set `NODE_ENV=production` in `.env`
- [ ] Use a production-grade database
- [ ] Enable HTTPS with valid SSL certificate
- [ ] Configure proper CORS origins (not `origin: true`)
- [ ] Set up log aggregation (e.g., CloudWatch, Datadog)
- [ ] Implement rate limiting
- [ ] Set up monitoring and alerts
- [ ] Use environment-specific Scalekit credentials
- [ ] Configure proper redirect URLs in Scalekit
- [ ] Update `PUBLIC_URL` to production domain

### Deployment Platforms

This server can be deployed to:
- **Google Cloud Run**
- **AWS Lambda** (with adapter)
- **Heroku**
- **Azure App Service**
- **DigitalOcean App Platform**
- **Your own VPS**

## Contributing

Contributions are welcome! Please:
1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests (when test suite is available)
5. Submit a pull request

## Support

For issues and questions:
- **Scalekit**: [docs.scalekit.com](https://docs.scalekit.com)
- **MCP Protocol**: [modelcontextprotocol.io](https://modelcontextprotocol.io)
- **This Project**: Open an issue on GitHub

## License

MIT License - See LICENSE file for details

## Acknowledgments

- Built with [Scalekit](https://scalekit.com) for OAuth authentication
- Uses [MCP SDK](https://github.com/anthropics/anthropic-sdk-typescript) for protocol implementation
- Powered by [Express.js](https://expressjs.com) for HTTP server

---

**Happy CRM-ing with Claude!** 🚀
