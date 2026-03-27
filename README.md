# Local Device Manager Agent

A local-first smart home device management web app supporting WiFi, Bluetooth, IR, WhatsApp control, and natural language commands.

## Features

- **Device Discovery** — mDNS/Bonjour (WiFi), BLE, IRBridge scanning
- **Device Control** — Connect, configure, and manage up to 10 concurrent devices
- **IR Control** — Control IR-only devices via USB adapter or smart gateway
- **WhatsApp Integration** — Control devices via WhatsApp messages with whitelist security
- **Natural Language Control** — Text or voice commands in Chinese and English
- **OpenClaw-style UI** — Dark dashboard with real-time status animations

## Tech Stack

- **Backend**: Node.js + Express + TypeScript + WebSocket
- **Frontend**: React + Tailwind CSS + React Router
- **Testing**: Jest + fast-check (property-based testing)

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

## Project Structure

```
├── server/          # Node.js backend
│   └── src/
│       ├── modules/ # Scanner, Connector, Configurator, IRController, NLUEngine, WhatsApp...
│       ├── registry/
│       ├── api/
│       └── __tests__/
├── client/          # React frontend
│   └── src/
│       ├── pages/
│       ├── components/
│       ├── hooks/
│       ├── stores/
│       └── modules/
└── .kiro/specs/     # Spec-driven development docs
```
