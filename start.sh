#!/bin/bash

# Chat Widget Backend - Node.js Start Script

echo "🚀 Starting Chat Widget Backend (Node.js)"
echo "============================================"

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js first."
    exit 1
fi

# Check Node.js version
NODE_VERSION=$(node --version)
echo "📦 Node.js version: $NODE_VERSION"

# Check if dependencies are installed
if [ ! -d "node_modules" ]; then
    echo "📥 Installing dependencies..."
    npm install
fi

# Check if .env file exists
if [ ! -f ".env" ]; then
    echo "⚠️  .env file not found. Using default configuration."
    echo "   Please copy .env.example to .env and configure as needed."
fi

# Check if private.key exists
if [ ! -f "private.key" ]; then
    echo "⚠️  private.key not found. Copy from ../api/private.key if available."
fi

# Check if PostgreSQL is running (optional check)
if command -v pg_isready &> /dev/null; then
    if pg_isready -q; then
        echo "✅ PostgreSQL is running"
    else
        echo "⚠️  PostgreSQL is not running. Make sure to start it before using the API."
    fi
fi

echo ""
echo "🎯 Starting server..."
echo "   Server will be available at: http://localhost:8080"
echo "   Health check: http://localhost:8080/health"
echo "   WebSocket: ws://localhost:8080/ws"
echo ""
echo "📝 Logs will appear below:"
echo "=========================="

# Start the server
npm start
