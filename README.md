# HAWX — Intelligent Multimodal AI Assistant

HAWX is a full-stack, production-style AI chatbot powered by **Groq** (`groq-sdk`, primary) with **optional Google Gemini** (`@google/genai`), **Real-Time Web Search Grounding**, a custom **3D Holographic Iridescent Hawk Orb** (`Three.js` + `React Three Fiber`), multimodal document & camera analysis, continuous two-way voice conversations, and complete chat management.

---

## Key Features

1. **HAWX Signature 3D Holographic Orb**
   - Transparent glossy glass sphere with Fresnel chromatic aura and internal reflections.
   - Symmetrical raised 3D hawk emblem inside the sphere rendered in luminous cyan, blue, lavender, violet, and soft pink iridescence.
   - Four reactive animation states: **Idle**, **Listening**, **Thinking**, and **Speaking** (displayed large on the Welcome Screen & Voice Mode, and compact in active chat headers).

2. **Real Gemini AI Integration + Live Web Search Grounding**
   - Progressive SSE streaming via Express backend (`POST /api/chat`) using the official `@google/genai` SDK.
   - Automatic Google Search grounding for time-sensitive queries (news, current events, public figures, sports, weather, prices, technology launches) with clickable source links and query badges.
   - Supports Stop Generation, Regenerate Response, and full multi-turn conversation context.

3. **Dual Voice Capabilities + AI Voice Playback**
   - **Microphone Voice Typing**: One-time speech-to-text input into the editable chat box (`SpeechRecognition` API).
   - **Dedicated "Start Voice" Mode**: Full-screen continuous two-way spoken conversation loop (`Listening -> Thinking -> Speaking -> Listening`) with the large reactive 3D orb, mute/unmute, interrupt/stop-speaking, and exit controls.
   - **Per-Message Speaker Button**: Natural text-to-speech playback (`SpeechSynthesis` API) with multilingual voice selection and rate controls.

4. **Multimodal File Attachments & Camera Integration**
   - Supports `PDF`, `DOC`, `DOCX`, `TXT`, `CSV`, `XLSX`, `XLS`, `PPT`, `PPTX`, `JPG`, `JPEG`, `PNG`, and `WEBP` (up to 20 MB per file).
   - Native Gemini PDF & Image vision/OCR + structured server-side extraction (`mammoth`, `xlsx`, `jszip` slide parser).
   - Live **Camera Capture Modal** (`getUserMedia`) with front/rear camera switching, capture, retake, and direct attachment.

5. **Complete Chat Management & UI**
   - Collapsible sidebar with separate **New Chat**, **Search Chats**, **Chat History** (pinned chats at top), **Saved Chats**, **Projects** (auto-detected & manual toggle), and **Settings**.
   - **Temporary Chat** mode (never stored in browser `localStorage`, with accurate privacy explanation).
   - **Find in Chat** with match counter (`X / Y`) and Next/Previous scrolling.
   - **Share Chat** with complete/selected messages, Clipboard copy, Native Web Share Sheet, WhatsApp, Telegram, Gmail, Messages, and real backend-hosted `/share/:id` links.
   - **Dark Mode & Light Mode** + **Multilingual Support**.

---

## Application Architecture

```text
HAWXcode/
├── server/
│   ├── index.ts                    # Express API, rate limiting, CORS, SSE, static SPA hosting
│   ├── types.ts                    # Shared backend interfaces
│   └── services/
│       ├── geminiService.ts        # @google/genai streaming, grounding & project classification
│       ├── webSearch.ts            # Time-sensitive query detection & grounding metadata merger
│       ├── fileParser.ts           # File validation & PDF/DOCX/XLSX/CSV/PPTX/Image extraction
│       └── shareStore.ts           # Persistent JSON store for shareable /share/:id snapshots
├── src/
│   ├── App.tsx                     # Root application state, chat flow, voice typing & routing
│   ├── types/chat.ts               # Frontend TypeScript interfaces
│   ├── components/
│   │   ├── orb/HawxOrb.tsx         # 3D Three.js / React Three Fiber holographic hawk orb
│   │   ├── sidebar/Sidebar.tsx     # Collapsible navigation (History, Saved, Projects, Search)
│   │   ├── chat/
│   │   │   ├── WelcomeScreen.tsx   # Large orb, greeting & 6 suggested prompt cards
│   │   │   ├── MessageBubble.tsx   # Markdown bubbles, citations, copy, regenerate & TTS
│   │   │   ├── MarkdownRenderer.tsx# GFM Markdown + highlight.js code blocks + Find highlights
│   │   │   ├── FindInChatBar.tsx   # In-chat search bar with Prev/Next navigation
│   │   │   └── ChatInput.tsx       # Auto-resizing input, attachments, camera, mic & Start Voice
│   │   ├── voice/VoiceModeOverlay.tsx  # Full-screen continuous two-way voice mode
│   │   ├── camera/CameraModal.tsx      # Camera capture & front/rear switching
│   │   ├── share/
│   │   │   ├── ShareModal.tsx          # Multi-platform share & real share URL generator
│   │   │   └── SharedConversationView.tsx # Read-only /share/:id viewer
│   │   ├── settings/SettingsModal.tsx  # Theme, language, search, voice & history management
│   │   └── common/ConfirmDialog.tsx    # Reusable confirmation dialog
│   ├── services/
│   │   ├── apiService.ts           # Streaming SSE client, file upload & share API calls
│   │   ├── storageService.ts       # localStorage persistence (excluding Temporary Chats)
│   │   └── ttsService.ts           # Non-overlapping multilingual SpeechSynthesis helper
│   └── utils/
│       ├── languages.ts            # Supported languages & BCP-47 speech codes
│       └── projectDetector.ts      # Smart project detection & title generation
└── tests/
    └── hawx.test.ts                # Vitest unit & integration test suite
```

---

## Setup & Running Instructions

### 1. Prerequisites
- **Node.js 20+ LTS** (with `npm`)
- A **Groq API Key** from [Groq Console](https://console.groq.com/keys) *(primary)* — and optionally a **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/apikey)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and add your Groq API key (Gemini key is optional):
```bash
cp .env.example .env
```
Edit `.env`:
```env
AI_PROVIDER=auto
GROQ_API_KEY=your_actual_groq_api_key
GROQ_MODEL=openai/gpt-oss-120b
GROQ_VISION_MODEL=meta-llama/llama-4-scout-17b-16e-instruct

# Optional: leave blank if using Groq only
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash

# Optional: Tavily key for Groq web search (uses built-in Google News RSS + DuckDuckGo search if omitted)
TAVILY_API_KEY=

PORT=3001
CORS_ORIGIN=http://localhost:5173
RATE_LIMIT_MAX=120
```
> **Security Note:** `.env` is gitignored. Never place `GROQ_API_KEY` or `GEMINI_API_KEY` in frontend `src/` files.

### 4. Run in Development Mode
Runs both the Express backend (`http://localhost:3001`) and Vite React frontend (`http://localhost:5173`) concurrently:
```bash
npm run dev
```
Open **http://localhost:5173** in Chrome or Edge (recommended for full Web Speech API voice features).

### Mobile Phone Access (Same Wi-Fi / LAN)
`vite.config.ts` binds with `host: true`, so Vite prints a **Network** URL (e.g., `http://192.168.x.x:5173`) when `npm run dev` starts:
- Open that `http://<your-PC-IP>:5173` URL on your iPhone or Android phone on the same Wi-Fi network (ensure Windows Firewall allows port `5173` if prompted).
- **Camera on Mobile HTTP**: Even over plain `http://` LAN, HAWX's Camera Modal provides an **Open Phone Camera** fallback (`<input capture>`) that launches your phone's native camera.
- **Live `getUserMedia` Camera Preview & Voice Mic**: Mobile browsers require a secure `HTTPS` context (or `localhost`) for live WebRTC camera preview and `SpeechRecognition` voice input. For full live voice/camera preview on a phone, serve behind HTTPS (e.g., Cloudflare Tunnel, ngrok, or reverse proxy).

### 5. Build & Run in Production Mode
```bash
npm run build
npm start
```

### 6. Run Automated Checks & Tests
```bash
npm run typecheck
npm test
```

---

## Capturing Screenshots for Project Reports

1. Start the app with `npm run dev` and open `http://localhost:5173`.
2. Recommended views to capture (`Win + Shift + S` on Windows or Chrome DevTools Device Toolbar for mobile screenshots):
   - **Welcome Screen (Dark & Light Mode)** showing the 3D Holographic HAWX Orb and 6 suggestion cards.
   - **Active Chat with Web Search Citations** (e.g., asking for latest tech news or current public figure updates).
   - **Document / Image Analysis** with uploaded PDF/XLSX/Image preview and markdown tables/code blocks.
   - **Full-Screen Start Voice Mode** showing the glowing orb in Listening/Speaking state.
   - **Sidebar Navigation** displaying pinned chats, Saved Chats, Projects, and Settings.
## 🌐 Try HAWX Live

**Experience HAWX AI directly in your browser!**

🚀 [Launch HAWX AI Chatbot](https://hawx-ai-chatbot.onrender.com)
