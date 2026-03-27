# Home Manager Agent

A self-hosted, local-first smart home management platform that unifies WiFi, Bluetooth, and infrared device control into a single web interface — with natural language understanding and WhatsApp remote access built in.

## Multi-Protocol Device Discovery & Control

- Auto-discovers WiFi devices via mDNS/Bonjour and Bluetooth devices via BLE advertisement — no manual IP entry required
- Connects, configures, and manages up to 10 devices concurrently with independent health monitoring per device
- Supports IR-only appliances (AC, TV, fans) through USB IR adapters or smart gateways acting as network-to-IR bridges
- Real-time device status tracking with 15-second heartbeat checks and automatic offline detection

## Natural Language Intelligence

- Control any device using plain text or voice commands in both Chinese and English — say "turn on the living room AC" or "把客廳冷氣打開"
- Pluggable NLU architecture: ships with a rule-based engine by default, with an optional LLM provider slot (Ollama / OpenAI) for complex commands
- Fuzzy device name resolution with alias support — no need to remember exact device IDs
- Conversation context tracking enables pronoun references like "turn that off too" based on your last command

## WhatsApp Remote Access

- Control your home appliances from anywhere by sending WhatsApp messages — no app install needed on your phone
- QR code pairing, phone number whitelist security, and automatic access logging for unauthorized attempts
- Exponential backoff auto-reconnect ensures the WhatsApp channel recovers gracefully from disconnections

## OpenClaw-Inspired Visual Dashboard

- Dark-themed, responsive UI built with React + Tailwind CSS, inspired by the OpenClaw Office design language
- Real-time dashboard with device statistics (total/online/offline), status overview cards, and quick navigation
- Device cards with live status animations (green pulse = online, yellow pulse = connecting, red = offline)
- Chat workspace for conversational device control with session persistence, streaming responses, and voice input via Web Speech API

## Production-Grade Architecture

- Clean front-end/back-end separation: React SPA communicates with a Node.js + Express backend via REST API + WebSocket
- Unified CommandRouter dispatches parsed intents to the correct module (Connector, Configurator, or IRController) based on action type and device protocol
- All async operations return typed `Result<T, E>` — no unhandled exceptions, every error includes a human-readable message and retryable flag
- 302 automated tests (275 server + 27 client) including property-based tests with fast-check covering 17 formal correctness properties
- Spec-driven development with full requirements, design, and task documentation included in `.kiro/specs/`

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Node.js + Express + TypeScript + WebSocket |
| Frontend | React + Tailwind CSS + React Router |
| Testing | Jest + fast-check (property-based testing) |
| WhatsApp | Baileys (self-hosted, no cloud dependency) |
| NLU | Rule-based engine + optional LLM (Ollama / OpenAI) |
| Voice | Web Speech API |

## Getting Started

### Backend

```bash
cd server
npm install
npx ts-node src/index.ts
```

Server runs on `http://localhost:3001`

### Frontend

```bash
cd client
npm install
npm run dev
```

App runs on `http://localhost:3000`

### Run Tests

```bash
# Server tests (275 tests)
cd server && npm test

# Client tests (27 tests)
cd client && npm test
```

## Project Structure

```
├── server/                # Node.js backend
│   └── src/
│       ├── modules/       # Scanner, Connector, Configurator, IRController,
│       │                  # HealthMonitor, NLUEngine, WhatsApp, CommandRouter
│       ├── registry/      # DeviceRegistry (local JSON persistence)
│       ├── api/           # REST API routes + WebSocket server
│       └── __tests__/     # Unit, property, and integration tests
├── client/                # React frontend
│   └── src/
│       ├── pages/         # Dashboard, DeviceList, ChatWorkspace, WhatsApp, Settings
│       ├── components/    # NavBar, DeviceCard, Toast
│       ├── hooks/         # useWebSocket
│       ├── stores/        # ChatSessionStore (localStorage persistence)
│       └── modules/       # SpeechRecognizer
└── .kiro/specs/           # Spec-driven development docs (requirements, design, tasks)
```

## License

MIT
