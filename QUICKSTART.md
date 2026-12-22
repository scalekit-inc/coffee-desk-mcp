# 🚀 Quick Start Guide

Get your CoffeeDesk CRM MCP Server running in 5 minutes!

## Prerequisites Checklist

- [ ] Node.js 18+ installed ([Download](https://nodejs.org))
- [ ] Scalekit account ([Sign up](https://app.scalekit.com))
- [ ] CoffeeDesk CRM API running
- [ ] Text editor (VS Code recommended)

## 5-Minute Setup

### Step 1: Install Dependencies (1 min)

```bash
git clone https://github.com/scalekit-inc/coffee-desk-mcp.git
cd coffee-desk-mcp
npm install
```

### Step 2: Configure Environment (2 min)

```bash
# Copy example to .env
cp .env.example .env

# Edit .env file
# Required fields:
# - SCALEKIT_ENVIRONMENT_URL
# - SCALEKIT_CLIENT_ID
# - SCALEKIT_CLIENT_SECRET
# - CRM_BASE_URL
# - API_SECRET_KEY
```

**Quick .env Template:**
```env
SCALEKIT_ENVIRONMENT_URL=https://your-env.scalekit.com
SCALEKIT_CLIENT_ID=skc_your_client_id
SCALEKIT_CLIENT_SECRET=sks_your_secret
PUBLIC_URL=http://localhost:3002
CRM_BASE_URL=https://your-crm-api.run.app
API_SECRET_KEY=your_api_key
```

### Step 3: Get Scalekit Credentials (1 min)

1. Go to [app.scalekit.com](https://app.scalekit.com)
2. Create new application
3. Copy credentials to `.env`
4. Add redirect URL: `http://localhost:3002/oauth/callback`

### Step 4: Start Server (1 min)

```bash
# Development mode
npm run dev

# You should see:
# 🚀 CoffeeDesk CRM MCP Server Started
# Port: 3002
```

### Step 5: Test (optional)

```bash
# Check health
curl http://localhost:3002/health

# Check discovery
curl http://localhost:3002/.well-known/oauth-protected-resource
```

## Add to Claude Desktop

### macOS
```bash
# Edit config
code ~/Library/Application\ Support/Claude/claude_desktop_config.json
```

### Windows
```bash
# Edit config
notepad %APPDATA%\Claude\claude_desktop_config.json
```

### Configuration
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

**Restart Claude Desktop** and you're done! 🎉

## First Test

Ask Claude:
```
"Show me all leads from the CRM"
```

Claude will:
1. Open browser for authentication
2. Ask you to sign in via Scalekit
3. Request permission for scopes
4. Return your CRM leads

## Common Issues

### "Cannot find module"
```bash
# Reinstall dependencies
rm -rf node_modules package-lock.json
npm install
```

### "Port already in use"
```bash
# Change port in .env
PORT=3003
```

### "Authentication failed"
- Verify Scalekit credentials
- Check redirect URLs in Scalekit dashboard
- Ensure `PUBLIC_URL` matches actual URL

### "CRM API request failed"
- Verify `CRM_BASE_URL` is correct
- Check `API_SECRET_KEY` is valid
- Ensure CRM API is running

## Next Steps

- [ ] Read [AUTHENTICATION_GUIDE.md](./AUTHENTICATION_GUIDE.md) to understand OAuth
- [ ] Check [README.md](./README.md) for full documentation
- [ ] Configure production deployment
- [ ] Add custom scopes
- [ ] Implement additional tools

## Development Tips

```bash
# Watch mode (auto-restart on changes)
npm run watch

# Build for production
npm run build

# Run production build
npm start

# Clean build artifacts
npm run clean
```

## Getting Help

- **Scalekit Docs**: https://docs.scalekit.com
- **MCP Protocol**: https://modelcontextprotocol.io
- **Issues**: Check logs in terminal

## Useful Commands

```bash
# View logs in real-time
npm run dev

# Test OAuth flow
curl http://localhost:3002/oauth/authorize?response_type=code&client_id=test

# Check what tools are available
# (After authentication in Claude)
# Ask Claude: "What CRM tools do you have access to?"
```

---

**That's it!** You should now have a working MCP server. Happy coding! 🎊
