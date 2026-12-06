<div align="center">

# 🩸 RaktKhoj (रक्तखोज)

### *Autonomous Emergency Blood Discovery & Two-Stage Cascading Donor Routing Engine*

**Bridging the fatal time gap between blood seekers, licensed blood banks, and verified voluntary donors.**

[![Live App](https://img.shields.io/badge/Live%20App-raktsetu--six.vercel.app-dc2626?style=for-the-badge&logo=vercel)](https://raktsetu-six.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](https://opensource.org/licenses/MIT)
[![PWA Ready](https://img.shields.io/badge/PWA-Offline--First-5A0FC8?style=for-the-badge)](https://web.dev/progressive-web-apps/)

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Turborepo](https://img.shields.io/badge/Monorepo-Turborepo-EF4444?logo=turborepo&logoColor=white)](https://turbo.build/repo)
[![Bun](https://img.shields.io/badge/Runtime-Bun%201.2+-000000?logo=bun&logoColor=white)](https://bun.sh/)
[![Next.js 16](https://img.shields.io/badge/Frontend-Next.js%2016-000000?logo=next.js&logoColor=white)](https://nextjs.org/)
[![Hono.js](https://img.shields.io/badge/Backend-Hono.js-E36002?logo=hono&logoColor=white)](https://hono.dev/)
[![Drizzle ORM](https://img.shields.io/badge/ORM-Drizzle-C5F74F?logo=drizzle&logoColor=black)](https://orm.drizzle.team/)
[![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL%20%2F%20Supabase-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Upstash Redis](https://img.shields.io/badge/Cache-Upstash%20Redis-00E9A3?logo=redis&logoColor=black)](https://upstash.com/)
[![Telegram Bot API](https://img.shields.io/badge/Dispatch-Telegram%20Bot-2CA5E0?logo=telegram&logoColor=white)](https://core.telegram.org/bots/api)
[![Firebase Cloud Messaging](https://img.shields.io/badge/Push%20%26%20OTP-Firebase%20FCM-FFCA28?logo=firebase&logoColor=black)](https://firebase.google.com/docs/cloud-messaging)

[🌐 Live Deployment](https://raktsetu-six.vercel.app) · [🎬 Watch Launch Reels](#-product-showcase--video-reels) · [🏛️ System Architecture](#-system-architecture-research-paper-specification) · [📡 API Reference](#-rest-api-reference) · [🛠️ Local Setup](#️-local-setup--development-guide)

</div>

---

## 🎬 Product Showcase & Video Reels

Experience how **RaktKhoj** reduces manual WhatsApp forwarding chaos by checking the **latest available eRaktKosh blood bank inventory** (cached per city for up to 15 minutes in Upstash Redis) first, and cascading to nearby compatible donors over **FCM Web Push** and **Telegram Bot** in parallel.

<table>
  <tr>
    <th width="50%">🎥 Product Launch Film (16:9 · 20s)</th>
    <th width="50%">📱 Vertical Emergency Reel (9:16 · 30s)</th>
  </tr>
  <tr>
    <td align="center">
      <a href="docs/media/raktkhoj-launch-film.mp4" title="Watch RaktKhoj Product Launch Film (16:9)">
        <img src="docs/media/raktkhoj-launch-poster.jpg" alt="RaktKhoj Product Launch Film Poster" width="100%" />
      </a>
      <br />
      <sub><b>1920×1080 Landscape</b> · Latest eRaktKosh discovery, 15m Upstash Redis city cache, parallel FCM + Telegram cascade, Express QR SOS &amp; Camps</sub>
      <br />
      <a href="docs/media/raktkhoj-launch-film.mp4"><b>▶ Watch / Download Launch Film (.mp4)</b></a>
    </td>
    <td align="center">
      <a href="docs/media/raktkhoj-vertical-reel.mp4" title="Watch RaktKhoj Vertical Emergency Reel (9:16)">
        <img src="docs/media/raktkhoj-vertical-poster.jpg" alt="RaktKhoj Vertical Emergency Reel Poster" width="60%" />
      </a>
      <br />
      <sub><b>1080×1920 Vertical Reel</b> · Hospital emergency story, real-time Waiting Room unlock &amp; scannable SOS QR flow</sub>
      <br />
      <a href="docs/media/raktkhoj-vertical-reel.mp4"><b>▶ Watch / Download Vertical Reel (.mp4)</b></a>
    </td>
  </tr>
</table>

---

## 📑 Table of Contents
1. [Product Showcase & Video Reels](#-product-showcase--video-reels)
2. [Executive Summary: What is RaktKhoj?](#-what-is-raktkhoj)
3. [The Healthcare Crisis: Problems We Face](#-the-healthcare-crisis-problems-we-face)
4. [The Solution: Two-Stage Active Cascade Engine](#-the-solution-two-stage-active-cascade-engine)
5. [Notification & Dispatch Ecosystem](#-notification--dispatch-ecosystem)
6. [Core Features & Capabilities](#-core-features--capabilities)
7. [Workflow Approach Comparison](#-workflow-approach-comparison)
8. [System Architecture (Research Paper Specification)](#-system-architecture-research-paper-specification)
   - [Publication-Grade Architecture Diagram](#publication-grade-architecture-diagram)
   - [End-to-End Emergency Lifecycle Sequence Diagram](#end-to-end-emergency-lifecycle-sequence-diagram)
   - [Request Finite State Machine (FSM)](#request-finite-state-machine-fsm)
9. [Mathematical Formulations & Core Algorithms](#-mathematical-formulations--core-algorithms)
   - [Haversine Geodesic Computation](#1-haversine-geodesic-computation)
   - [Spatial Bounding Box Optimization](#2-spatial-bounding-box-optimization)
   - [Red Blood Cell (RBC) Compatibility Set Theory](#3-red-blood-cell-rbc-compatibility-set-theory)
10. [Zero-Trust Security & Cryptographic Privacy Architecture](#-zero-trust-security--cryptographic-privacy-architecture)
11. [Monorepo Structure & Technical Blueprint](#-monorepo-structure--technical-blueprint)
12. [REST API Reference](#-rest-api-reference)
13. [Local Setup & Development Guide](#-local-setup--development-guide)
14. [Future Roadmap & Research Directions](#-future-roadmap--research-directions)
15. [Citation](#-citation)
16. [License & Acknowledgments](#-license--acknowledgments)

---

## 🔍 What is RaktKhoj?

**RaktKhoj (रक्तखोज)** is a mission-critical emergency blood discovery and automated routing Progressive Web Application (PWA) designed to reduce coordination delays during medical emergencies.

Unlike traditional static donor directories or ad-hoc social media messaging chains, RaktKhoj functions as an **autonomous, privacy-preserving routing engine**. When an emergency occurs, it coordinates institutional stock lookup with an automated volunteer donor cascade, utilizing real-time geographic proximity, precise Red Blood Cell (RBC) and blood component compatibility, and cryptographic contact locking.

> **RaktKhoj Core Mission:** *Bridging the fatal time gap between blood seekers, licensed blood banks, and verified voluntary donors.*

---

## ⚠️ The Healthcare Crisis: Problems We Face

Emergency blood discovery is often slowed by five systemic bottlenecks:

![Critical Blood Logistics Bottlenecks Solved by RaktKhoj](docs/media/diagrams/healthcare-problem.svg)

### The 5 Systemic Failures:
1. **Severe Inventory Fragmentation**: Government portals (such as eRaktKosh) update asynchronously; local private hospital banks maintain isolated siloes without standardized open APIs.
2. **Manual Directory Latency**: Emergency transfusions are time-critical, yet families often lose vital minutes calling unverified or inactive phone directories.
3. **Inaccurate Blood Compatibility Matching**: Public pleas often search solely for identical blood groups (e.g., asking exclusively for `B+` when `O+`, `B-`, or `O-` whole blood/RBCs are medically viable), unnecessarily reducing donor reach.
4. **Donor Fatigue & Privacy Violations**: Voluntary donors who post phone numbers publicly suffer persistent harassment, spam, and uncoordinated calls long after emergencies resolve.
5. **High Friction in App Adoption**: Requiring an emergency seeker to download a heavy native app from an app store while in an ICU waiting room creates unacceptable friction.

---

## 💡 The Solution: Two-Stage Active Cascade Engine

RaktKhoj resolves these bottlenecks through a **deterministic, two-stage cascading architecture**:

![RaktKhoj Two-Stage Emergency Blood Discovery Workflow](docs/media/diagrams/two-stage-routing.svg)

### 1. Stage 1: Institutional Discovery (Licensed Blood Banks)
- Instantly queries licensed regional blood banks within a customizable radius (**5 km, 10 km, 50 km**).
- Integrates local database cache backed by a resilient **eRaktKosh proxy** (4s upstream timeout before fallback) and a **15-minute Upstash Redis city cache** for fast repeat city lookups.
- If verified units exist, the seeker is routed directly to the bank with navigation coordinates, stock count, and direct helpline access.

### 2. Stage 2: Active Community Fallback (Volunteer Donor Cascade)
- If institutional stock is depleted or unreachable, the system cascades into **Community Emergency Mode**.
- The **Donor Matcher Engine** filters registered volunteer donors based on:
  - Strict **ABO/Rh Red Blood Cell & component compatibility**.
  - **Geographic proximity** computed via bounding box spatial indexing and Haversine distance calculations.
  - **Soft medical eligibility criteria** (minimum 90-day cooldown for males, 120-day for females).
- Dispatches emergency alerts with high-priority action buttons without exposing donor or seeker identity until accepted.

---

## 📲 Notification & Dispatch Ecosystem

RaktKhoj employs an enterprise-grade, asynchronous **Notification Outbox** architecture with worker leasing, idempotency keys, and exponential backoff.

| Channel | Current Status | Primary Operational Responsibility | Technical Mechanism |
| :--- | :--- | :--- | :--- |
| **Telegram Bot** | **Active & Live** | **Real-Time Notification Confirmation & Dispatch**<br>• Urgent alert delivery with hospital & distance details<br>• Interactive inline buttons: `❤️ I'm Available` / `❌ Not Available`<br>• Donor status checking (`/status`), linking (`/start <token>`), and unlinking (`/unlink`) | Telegram Bot API (`sendPhoto`, `sendMessage`, `inline_keyboard`, Long Polling & Webhooks) |
| **FCM (Firebase Cloud Messaging)** | **Active & Live** | **Web Push Alerts & Optional Device OTP Push**<br>• High-priority emergency donor alerts (Accept / Decline action buttons)<br>• Optional push delivery of verification OTPs when the requesting device supplies an `fcmToken`<br>• Background service worker push triggers on PWA | Firebase Admin SDK v14, Web Push Protocol via VAPID keys |
| **SMS / OTP Provider** | **Active & Configurable** | **Phone Verification OTP Delivery**<br>• Dispatches phone verification OTPs via `ProductionSmsProvider` (`OTP_PROVIDER_API_KEY`, `FAST2SMS_API_KEY`, or `TWILIO_AUTH_TOKEN`), with `DevOtpProvider` in local development (and optional Firebase Phone Auth on client)<br>• FCM itself delivers push notifications rather than SMS | `apps/api/src/services/otp-service.ts` (`POST /api/v1/auth/otp/send`) |
| **WhatsApp Cloud API** | **Roadmap Integration** | **Omnichannel Outbound Outreach (Future Scale)**<br>• Interactive WhatsApp Template messages with quick-reply buttons<br>• Bi-directional webhook verification and status receipts | Meta WhatsApp Business Graph API (Designed in [`apps/api/src/services/mock-store.ts`](apps/api/src/services/mock-store.ts)) |

> [!NOTE]
> **Telegram + FCM + SMS Strategy**: Using Telegram and FCM Web Push for emergency donor alerts avoids per-SMS costs on outbound cascades and bypasses DND (Do Not Disturb) filtering. Phone verification OTPs are dispatched via the configured SMS provider (`otp-service.ts`), with an optional FCM push mirror when the requesting device provides an `fcmToken`.

---

## 🚀 Core Features & Capabilities

### 1. ⚡ Deterministic Two-Stage Cascade Engine
- Bounded donor batch query ($N \le 50$) with a server-enforced $50\text{ km}$ maximum radius cap.
- Automatic escalation from institutional stock to nearby community donors.

### 2. 🧬 Component-Specific Compatibility Rules
- Separate compatibility matrices are enforced per requested component in `packages/shared/src/blood-compatibility.ts`:
  - **Packed Red Blood Cells (`PRBC`)**: Uses the standard RBC antigen compatibility matrix (`O-` universal RBC donor; `AB+` universal RBC recipient).
  - **Whole Blood (`whole_blood`)**: Requires identical ABO group with compatible Rh factor (`O-` / `O+` to `O+`, `A-` / `A+` to `A+`, etc.) due to donor plasma antibodies.
  - **Fresh Frozen Plasma (`FFP`) & Platelets (`platelets`)**: Follow inverse ABO plasma rules (`AB` donors lack anti-A/anti-B antibodies; `O` recipients can receive plasma from all ABO groups).
- An instant **Component Quick-Switch Bar** lets seekers switch between components on blood bank search results.
- Final transfusion suitability and cross-matching always remain subject to licensed blood-centre or hospital confirmation.

### 3. 🗺️ Interactive Radar, QR SOS & Donation Camps
- Built with [Leaflet](https://leafletjs.com/) and OpenStreetMap.
- Dynamic seeker epicenter pin, interactive blood bank inventory markers, and visual distance radii (5 km, 10 km, 50 km).
- **Express QR SOS (`/sos`)**: Scannable hero QR code launches a streamlined full-viewport mobile emergency wizard for rapid hospital-bedside requests.
- **Blood Donation Camps (`/camps`)**: Interactive camp discovery map, upcoming local drives, and direct camp registration.
- Geolocation auto-detection with fallback manual State/District hierarchy selector across India.

### 4. 🔒 Zero-Trust Cryptographic Privacy & Donor Self-Service
- **Seeker Token (`requestViewToken`)**: Grants access to real-time Waiting Room status without requiring an account.
- **Close Token (`requestCloseToken`)**: Allows one-click cancellation once blood is acquired, immediately halting all outbound donor notifications and redirecting cleanly.
- **Donor Token (`donorResponseToken`)**: Secure one-time capability allowing donors to accept or decline directly from Telegram or Push without signing in.
- **Phone numbers remain strictly hidden** until a donor explicitly clicks **Accept**.
- **Donor Dashboard**: When a donation is verified/fulfilled, donors can download a platform-issued **Certificate of Appreciation (PDF)** (`jspdf`) from their donation history (distinct from a medical or blood-centre-issued donation record), manage Telegram/FCM linkage, and permanently delete their account (`DELETE /api/v1/donors/profile/:id`).

### 5. 🌐 Offline-First PWA (Progressive Web App)
- Instant installation on Android, iOS, Windows, and macOS with zero app store overhead.
- Service Worker caching (`public/sw.js`) stores the application shell and static map tiles.
- Dedicated offline rescue screen (`/offline`) maintaining emergency hospital telephone hotlines even without active internet connectivity.

### 6. 🇮🇳 Native Bilingual Interface (Hindi & English)
- Complete end-to-end localization using `next-intl`.
- Culturally tailored terminology in Hindi (रक्त समूह, आपातकालीन अनुरोध, रक्तदाता डैशबोर्ड) and English.

---

## 🏆 Workflow Approach Comparison

The table below contrasts common emergency blood coordination workflows with RaktKhoj's implemented architecture (not independently benchmarked industry metrics):

| Workflow Dimension | Traditional Blood Banks | Ad-Hoc Social / Messaging Groups | Typical Directory Apps | **RaktKhoj (रक्तखोज)** |
| :--- | :---: | :---: | :---: | :---: |
| **Coordination Model** | Manual phone inquiries | Unstructured message forwarding | Directory / manual lookup | **Automated async outbox cascade** |
| **Inventory Discovery** | Direct phone verification | None | Varies by platform | **Latest available eRaktKosh stock (15m Redis cache) + DB** |
| **Matching Logic** | Exact group inquiry | Human guesswork | Radius-based | **Component-specific compatibility + geodesic box** |
| **Donor Contact Privacy** | Offline registers | Publicly exposed phone numbers | Platform-managed | **Capability token gating (HMAC-SHA256)** |
| **Notification Delivery** | None | Manual forwarding | App push | **Parallel Telegram Bot + FCM Web Push** |
| **Access Model** | Physical visit / phone | Messaging app required | Native app download | **Installable Web PWA** |
| **Request Lifecycle** | Manual | Unbounded stale forwards | Manual close | **Atomic close token & 3h TTL expiry** |
| **Language Support** | Regional | Unstructured | Varies by app | **English & Hindi (`next-intl`)** |

---

## 🏛️ System Architecture (Research Paper Specification)

### Publication-Grade Architecture Diagram

![RaktKhoj Six-Layer System Architecture](docs/media/diagrams/system-architecture.svg)

---

### End-to-End Emergency Lifecycle Sequence Diagram

![RaktKhoj End-to-End Emergency Lifecycle Sequence](docs/media/diagrams/emergency-lifecycle.svg)

---

<details>
<summary><b>Technical Reference: Request Finite State Machine (FSM)</b> — click to expand exact persisted states &amp; transitions</summary>

<br />

![RaktKhoj Blood Request Finite State Machine](docs/media/diagrams/request-state-machine.svg)

> **State Semantics:** The backend preserves six states (`searching`, `bank_found`, `donors_notified`, `fulfilled`, `cancelled`, `expired`) in `apps/api/src/services/request-service.ts`. Currently, `fulfilled` represents either a confirmed Stage 1 blood bank match or Stage 2 donor acceptance with contact unlocked in the Waiting Room — **not** proof of a completed physical donation or transfusion. If an accepted donor subsequently declines, the request transitions back to `donors_notified`. Both `cancelled` and `expired` (3-hour TTL) are terminal states.

</details>

---

## 🧮 Mathematical Formulations & Core Algorithms

### 1. Haversine Geodesic Computation
To compute the true great-circle surface distance between emergency seeker coordinates $(\phi_1, \lambda_1)$ and donor coordinates $(\phi_2, \lambda_2)$ on Earth's ellipsoid:

$$\Delta\phi = \phi_2 - \phi_1, \quad \Delta\lambda = \lambda_2 - \lambda_1$$

$$a = \sin^2\left(\frac{\Delta\phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta\lambda}{2}\right)$$

$$c = 2 \cdot \operatorname{atan2}\left(\sqrt{a}, \sqrt{1-a}\right)$$

$$d = R \cdot c$$

*Where $R = 6371\text{ km}$ (mean radius of Earth). Implemented in [`packages/shared/src/geo-utils.ts`](packages/shared/src/geo-utils.ts).*

### 2. Spatial Bounding Box Optimization
Directly computing the transcendental Haversine formula across thousands of database rows induces high CPU overhead. RaktKhoj applies an initial planar bounding box filter:

$$\Delta\phi_{\text{lat}} = \frac{r}{R} \cdot \left(\frac{180^\circ}{\pi}\right)$$

$$\Delta\lambda_{\text{lon}} = \frac{r}{R \cdot \cos(\phi_1 \cdot \frac{\pi}{180^\circ})} \cdot \left(\frac{180^\circ}{\pi}\right)$$

$$\text{Search Box} = \left[\phi_1 - \Delta\phi_{\text{lat}}, \phi_1 + \Delta\phi_{\text{lat}}\right] \times \left[\lambda_1 - \Delta\lambda_{\text{lon}}, \lambda_1 + \Delta\lambda_{\text{lon}}\right]$$

This reduces candidate pool evaluation complexity from $\mathcal{O}(N)$ to $\mathcal{O}(\log N)$ using indexed latitude/longitude b-trees before exact geodesic distance calculation.

### 3. Red Blood Cell (RBC) Compatibility Set Theory
Let $\mathcal{G} = \{ \text{O-}, \text{O+}, \text{A-}, \text{A+}, \text{B-}, \text{B+}, \text{AB-}, \text{AB+} \}$ represent the set of blood types.
The mapping function $\mathcal{C}_{\text{RBC}}: \mathcal{G} \to \mathcal{P}(\mathcal{G})$ maps a recipient blood group $R$ to the ordered compatible donor set $\mathcal{D}$:

$$\mathcal{C}_{\text{RBC}}(R) = \{ D \in \mathcal{G} \mid \text{Antigens}(D) \subseteq \text{Antigens}(R) \land \text{Rh}(D) \implies \text{Rh}(R) \}$$

| Recipient ($R$) | Primary Preferred | Medically Acceptable Donor Set $\mathcal{C}_{\text{RBC}}(R)$ | Universal Applicability |
| :---: | :---: | :--- | :---: |
| **O-** | O- | $\{ \text{O-} \}$ | Universal Donor for all groups |
| **O+** | O+ | $\{ \text{O+}, \text{O-} \}$ | Compatible with all positive groups |
| **A-** | A- | $\{ \text{A-}, \text{O-} \}$ | Compatible with A-, A+, AB-, AB+ |
| **A+** | A+ | $\{ \text{A+}, \text{A-}, \text{O+}, \text{O-} \}$ | Compatible with A+, AB+ |
| **B-** | B- | $\{ \text{B-}, \text{O-} \}$ | Compatible with B-, B+, AB-, AB+ |
| **B+** | B+ | $\{ \text{B+}, \text{B-}, \text{O+}, \text{O-} \}$ | Compatible with B+, AB+ |
| **AB-** | AB- | $\{ \text{AB-}, \text{A-}, \text{B-}, \text{O-} \}$ | Compatible with AB-, AB+ |
| **AB+** | AB+ | $\{ \text{AB+}, \text{AB-}, \text{A+}, \text{A-}, \text{B+}, \text{B-}, \text{O+}, \text{O-} \}$ | **Universal Recipient** |

*Formulated in [`packages/shared/src/blood-compatibility.ts`](packages/shared/src/blood-compatibility.ts). The matrix above applies specifically to **Packed Red Blood Cells (`PRBC`)**. **Whole Blood** enforces identical ABO group with compatible Rh factor (`WHOLE_BLOOD_COMPATIBILITY`), while **Fresh Frozen Plasma (`FFP`)** and **Platelets** follow inverse ABO plasma rules (`PLASMA_COMPATIBILITY` / `PLATELET_COMPATIBILITY`). Final transfusion suitability is always subject to licensed blood-centre or hospital confirmation.*

---

## 🔐 Zero-Trust Security & Cryptographic Privacy Architecture

RaktKhoj enforces a strict **Capability-Based Cryptographic Security** model designed to resist malicious crawling, denial-of-service, and donor data harvesting.

| Token Name | Generation Scope | Target Endpoint | Purpose & Security Guarantee |
| :--- | :--- | :--- | :--- |
| `requestViewToken` | Request Creation | `GET /api/v1/requests/:id` | Grants read access to live Waiting Room status; masks donor phone until accepted; bound to request UUID. |
| `requestCloseToken` | Request Creation | `POST /api/v1/requests/:id/close` | Single-use cancellation ticket; immediately terminates pending outbox dispatches. |
| `donorResponseToken` | Outbox Dispatch | `POST /api/v1/push/respond` & Telegram Action | Signed deep-link capability for donor Accept/Decline without requiring login. |
| `verificationTicket` | OTP Verification | `POST /api/v1/donors/register` | Single-use HMAC token with embedded nonce; prevents replay attacks. |

### Privacy-by-Design Invariants:
1. **No Public Donor Directory**: It is impossible for any user or bot to fetch a directory of donors or scrape telephone numbers.
2. **Contact Isolation**: A donor's telephone number is only decipherable by the emergency seeker *if and only if* that donor has actively submitted an `accepted` decision.
3. **Single-Use Cryptographic Nonces**: OTP verification tickets contain unique UUID nonces stored in `consumed_ticket_nonces` table to prevent replay attacks.
4. **Rate Limiting**: Distributed PostgreSQL-backed sliding window rate limiters protect SMS and Telegram dispatch nodes against flooding.

---

## 📂 Monorepo Structure & Technical Blueprint

RaktKhoj is built as a high-performance monorepo powered by **Turborepo** and **Bun**:

```
.
├── apps/
│   ├── web/                    # Next.js 16 App Router PWA
│   │   ├── app/[locale]/       # Bilingual Internationalized Routes (en / hi)
│   │   │   ├── search/         # Emergency Discovery & Component Quick-Switch
│   │   │   ├── sos/            # Express Mobile QR SOS Flow
│   │   │   ├── camps/          # Blood Donation Camps Map & Registration
│   │   │   ├── request/[id]/   # Live Seeker Waiting Room
│   │   │   ├── donor/          # 5-Step Donor Registration, Dashboard & PDF Certificate
│   │   │   └── offline/        # Emergency Offline-First Directory Screen
│   │   ├── components/         # Leaflet Map, Telegram Connect, Push Opt-in
│   │   └── public/sw.js        # High-resilience Service Worker caching
│   │
│   ├── api/                    # Hono.js High-Performance REST API on Bun
│   │   └── src/
│   │       ├── routes/         # blood-banks, donors, requests, telegram, push, auth
│   │       ├── services/       # donor-matcher, eraktkosh-proxy, notification-outbox, otp
│   │       │   └── telegram/   # telegram-bot, telegram-notifier, telegram-store
│   │       ├── middleware/     # Distributed rate-limiter & security sanitizers
│   │       └── worker.ts       # Standalone background notification worker
│   │
│   └── docs/                   # Engineering specifications & audit reports
│
├── packages/
│   ├── shared/                 # Isomorphic domain logic (RBC Matrix, Haversine, i18n, Zod)
│   ├── db/                     # Drizzle ORM schemas & PostgreSQL migrations
│   ├── ui/                     # Accessible shadcn/ui components tuned for Tailwind CSS v4
│   ├── eslint-config/          # Shared ESLint configuration
│   └── typescript-config/      # Shared strict tsconfig
├── Dockerfile                  # Containerization specification for API & Web
└── turbo.json                  # Turborepo task pipeline configuration
```

---

## 📡 REST API Reference

All requests and responses use JSON format with standard HTTP status codes.

| Method | Endpoint | Description | Auth / Scope |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | System health, uptime & DB status | Public |
| `GET` | `/api/v1/blood-banks/search` | Search licensed banks with latest available stock | Public (`lat`, `lng`, `radiusKm`, `bloodGroup`) |
| `GET` | `/api/v1/blood-banks/states` | Master list of Indian states | Public |
| `GET` | `/api/v1/blood-banks/districts/:state` | District list for given state | Public |
| `GET` | `/api/v1/camps` | Discover upcoming blood donation camps | Public |
| `POST` | `/api/v1/auth/otp/send` | Trigger verification OTP (SMS provider + optional FCM push) | Rate Limited (Phone Number) |
| `POST` | `/api/v1/auth/otp/verify` | Verify OTP and receive `verificationTicket` | Public (Phone + OTP Code) |
| `POST` | `/api/v1/donors/register` | Register verified donor profile | `verificationTicket` required |
| `DELETE` | `/api/v1/donors/profile/:id` | Permanently delete donor account & tokens | Donor Session / Token |
| `POST` | `/api/v1/requests` | Create emergency blood request | Public / Verified Phone |
| `GET` | `/api/v1/requests/:id` | Poll request status & unlocked donors | `requestViewToken` required |
| `POST` | `/api/v1/requests/:id/close` | Cancel and close active request | `requestCloseToken` required |
| `POST` | `/api/v1/push/respond` | Record donor Accept/Decline action | `donorResponseToken` required |
| `POST` | `/api/v1/telegram/webhook` | Telegram Bot update handler | Secret Webhook Token |

---

## 🛠️ Local Setup & Development Guide

### Prerequisites
- [Bun](https://bun.sh/) (v1.2.0 or higher recommended)
- [Node.js](https://nodejs.org/) (v20+ LTS)
- [PostgreSQL](https://www.postgresql.org/) database (Local instance or Supabase)
- Telegram Bot Token (obtained from [@BotFather](https://t.me/BotFather))
- Firebase Project credentials (for FCM push notifications)

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/Ganesh07A/raktsetu.git
cd raktsetu

# Install all monorepo dependencies using Bun
bun install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` in the root and in `apps/api/.env`:

```env
# Database Connection (PostgreSQL / Supabase)
DATABASE_URL="postgresql://postgres:password@localhost:5432/raktkhoj"

# Security & Capability Token Signatures
DONOR_SESSION_SECRET="your-ultra-secure-hmac-sha256-secret-key-min-32-chars"

# Telegram Bot Integration (Notification Confirmations)
TELEGRAM_BOT_TOKEN="123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ"
TELEGRAM_BOT_USERNAME="RaktKhojDonorBot"

# Firebase Cloud Messaging (OTP & Urgent Alerts)
FIREBASE_PROJECT_ID="your-firebase-project-id"
FIREBASE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'

# Public Web Origin
PUBLIC_WEB_ORIGIN="http://localhost:3000"
PUBLIC_API_URL="http://localhost:3001"
```

### 3. Database Migration & Seeding
```bash
# Push database schemas via Drizzle ORM
bun run db:push

# (Optional) Seed blood banks & test donors
bun run db:seed
```

### 4. Run Development Servers
```bash
# Start all microservices in parallel via Turborepo
bun run dev
```
- **Web PWA**: [http://localhost:3000](http://localhost:3000)
- **API Server**: [http://localhost:3001](http://localhost:3001)
- **API Health Check**: [http://localhost:3001/health](http://localhost:3001/health)

---

## 🔮 Future Roadmap & Research Directions

- [ ] **WhatsApp Cloud API Integration**: Launch official omnichannel WhatsApp interactive messaging templates to reach non-Telegram users.
- [ ] **Drone Delivery Corridor Integration**: Interfacing with autonomous medical delivery drones (e.g., ANRA / Skye Air) for rapid transport of rare negative blood units between district hubs.
- [ ] **AI-Powered Predictive Shortage Forecasting**: Machine Learning models trained on historical trauma and festival seasons to pre-alert volunteer donors 48 hours prior to anticipated regional supply deficits.
- [ ] **Wearable Health Vitals Sync**: Integration with Apple Health / Android Health Connect to automatically monitor donor hemodynamics post-donation.

---

## 📄 Citation

If you reference or build upon RaktKhoj in your work, please use the software citation below (also provided in [`CITATION.cff`](CITATION.cff)):

```bibtex
@software{raktkhoj2026,
  title={RaktKhoj (RaktSetu): Emergency Blood Discovery and Cascading Donor Routing Engine},
  author={{RaktKhoj Contributors}},
  year={2026},
  version={1.0.0},
  url={https://github.com/Ganesh07A/raktsetu}
}
```

---

## ⚖️ License & Acknowledgments

Distributed under the **MIT License**. See `LICENSE` for more information.

- **eRaktKosh (Ministry of Health and Family Welfare, Govt. of India)** for facilitating open public healthcare blood bank directories.
- **Telegram & Firebase Teams** for resilient real-time telecommunication infrastructure.
- **OpenStreetMap & Leaflet** for open-source geospatial mapping.
- Dedicated to voluntary blood donors across the globe whose selfless contributions save millions of lives daily.

<p align="center">
  <b>Built with ❤️ for saving lives across India and beyond.</b><br>
  <sub>RaktKhoj Platform</sub>
</p>
