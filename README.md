<div align="center">

# Image Steganography — Zero-Ghosting Full-Stack Web Studio

**Hide any secret image inside an ordinary photo with zero visible trace, manage operation history, and administer the platform with role-based access control.**

![React 19](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express%205-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?style=flat-square&logo=sqlite&logoColor=white)
![Sharp](https://img.shields.io/badge/Sharp-Adaptive%20LSB-10b981?style=flat-square)
![Course](https://img.shields.io/badge/CS--301L-FSD%20CCA-1e3a8a?style=flat-square)

*Full Stack Development (`CS-301L`) Complex Computing Activity (CCA) — Air University, Aerospace & Aviation Campus, Kamra*

</div>

---

## Application Preview

<table>
  <tr>
    <td width="50%" align="center">
      <strong>JWT Auth Gate & Demo Accounts</strong><br/><br/>
      <img src="docs/screenshots/01_auth_login.png" alt="JWT Login and Registration Gate" width="100%" />
    </td>
    <td width="50%" align="center">
      <strong>Hide Image Studio (51.94 dB + Compare Slider)</strong><br/><br/>
      <img src="docs/screenshots/03_studio_hide_result.png" alt="Hide Image Studio with Interactive Comparison Slider" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <strong>Reveal Image Studio (Full-Quality Recovery)</strong><br/><br/>
      <img src="docs/screenshots/reveal-studio.png" alt="Reveal Image Studio recovering the hidden image" width="100%" />
    </td>
    <td width="50%" align="center">
      <strong>Admin Control Panel (KPIs & Settings)</strong><br/><br/>
      <img src="docs/screenshots/05_admin_overview.png" alt="Admin Control Panel Overview and System Settings" width="100%" />
    </td>
  </tr>
</table>

---

## Why Zero-Ghosting Matters

Traditional 4-bit LSB steganography changes pixel channels by up to **±15 out of 255** (~25 dB PSNR), leaving faint ghost outlines of the secret image visible when zoomed in.

Our **STG2 Adaptive Engine** ([`backend/steganography.js`](backend/steganography.js)) eliminates ghosting completely:

| Metric | Legacy 4-Bit LSB | Our STG2 Zero-Ghosting Engine |
| :--- | :--- | :--- |
| **Max Pixel Change** | ±15 / 255 (visible on zoom) | **±1 / 255** (1-bit LSB) — invisible to the human eye |
| **Visual Fidelity (PSNR)** | ~25 dB | **> 51 dB** (500× less distortion) |
| **Spatial Ghosting** | Faint outline visible in dark areas | **0% Ghosting** (deterministic Mulberry32 PRNG XOR whitening) |
| **Recovered Secret Quality** | Posterized 4-bit colors | **Crisp full-color recovery** at original detail |
| **Server Disk Storage** | Often temp files | **Zero disk writes for images** — strictly in-memory (`multer.memoryStorage()`) |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend (React 19 + Next.js 16 — Port 3000)"]
        AUTH["Auth Gate (Login / Register + Demo Fill)"]
        STUDIO["Hide / Reveal Studio + Picsum Sample Picker"]
        HIST["Searchable My History & Admin Control Panel"]
    end

    subgraph Server["Backend (Node.js + Express 5 — Port 8000)"]
        MW["JWT Auth + RBAC (admin/user) + Maintenance Guard + Multer RAM"]
        ENG["Sharp RGB Pipeline + Adaptive 1-Bit/2-Bit PRNG LSB (STG2)"]
        EXT["Picsum Photos External REST Proxy + Offline Sharp Fallback"]
        DB["SQLite (node:sqlite) — 4 Relational Tables"]
    end

    AUTH -->|"POST /api/auth/login or /register"| MW
    STUDIO -->|"POST /encode or /decode (Bearer + FormData)"| MW
    STUDIO -->|"GET /api/external/sample-covers & :id"| EXT
    HIST -->|"GET/DELETE /api/records & /api/admin/*"| MW
    MW --> ENG
    MW --> DB
    ENG -->|"Lossless image/png + PSNR/Record Headers"| STUDIO
```

---

## Key Features

- **JWT + bcryptjs Authentication & RBAC:** Stateless Bearer JWT auth (`auth.js`) with `bcryptjs` password hashing, `user` and `admin` roles, suspended-account lockouts (`403`), and self-demotion/self-delete guards.
- **Zero-Ghosting STG2 Steganography Engine:** Adaptive 1-bit / 2-bit LSB embedding with deterministic Mulberry32 PRNG XOR whitening (`0x57e60a1b`) and real-time PSNR telemetry (`X-Stego-Bits`, `X-Stego-PSNR`).
- **Interactive Drag-to-Compare Slider & Reveal Studio:** Hardware-accelerated `clip-path` slider to inspect *Original Cover* vs *Stego Image* (plus Side-by-Side mode), and one-click PNG recovery.
- **Picsum Photos External REST API Integration:** Browse curated sample covers from Picsum Photos via `/api/external/sample-covers` with server-side CORS proxying (`/api/external/sample-cover/:id`) and an offline Sharp fallback generator.
- **Searchable My History:** Persistent per-user operation history (`encode` / `decode` metadata, PSNR, bit-depth, payload size) with keyword search, operation filter, and delete actions.
- **Admin Control Panel:** Dedicated administrative workspace with:
  - **Overview:** Platform KPIs (total users, active users, operations, average PSNR) and recent audit activity.
  - **System Settings:** Live controls for `max_upload_mb`, `maintenance_mode`, and `site_notice`.
  - **User Management:** Promote/demote roles, suspend/reactivate accounts, and delete users.
  - **All Records & Audit Logs:** Global record moderation and full security/admin audit trail.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Next.js 16 (App Router), TypeScript 5, Tailwind CSS v4, shadcn/ui (Radix UI), `react-dropzone`, `next-themes`, Lucide Icons |
| **Backend** | Node.js 24, Express 5, Multer (`memoryStorage`), Sharp, `jsonwebtoken`, `bcryptjs`, CORS |
| **Database** | Built-in SQLite (`node:sqlite`) with `backend/database.sql` schema (4 relational tables with `ON DELETE CASCADE` / `SET NULL`) |
| **External API** | Picsum Photos REST API (`https://picsum.photos`) via authenticated backend proxy |
| **Workflow** | Feature-branch Git workflow (`dev` → Pull Request Review → `main`) |

---

## Database Schema (`backend/database.sql`)

| Table | Purpose | Key Constraints |
| :--- | :--- | :--- |
| `users` | Accounts, bcrypt hashes, RBAC roles (`user`/`admin`), status (`active`/`suspended`) | `UNIQUE(email)`, `CHECK` on `role` & `status` |
| `stego_records` | Encode/decode telemetry (filenames, `lsb_bits`, `psnr_db`, `payload_bytes`, `decode_mode`) | `user_id REFERENCES users(id) ON DELETE CASCADE` |
| `system_settings` | Admin-controlled runtime config (`max_upload_mb`, `maintenance_mode`, `site_notice`) | `key TEXT PRIMARY KEY` |
| `audit_logs` | Security & admin action trail (login, register, settings update, user/record moderation) | `actor_user_id REFERENCES users(id) ON DELETE SET NULL` |

---

## Project Structure

```text
Image-Stegnography/
├── backend/
│   ├── auth.js                # JWT signing/verification, bcryptjs helpers, requireAuth & requireAdmin
│   ├── database.sql           # Relational 4-table SQLite schema & default settings seed
│   ├── db.js                  # node:sqlite initialization, seeding, and query helpers
│   ├── server.js              # Express 5 REST API (Auth, Encode/Decode, Records, External Proxy, Admin)
│   ├── steganography.js       # Zero-Ghosting STG2 adaptive 1-bit/2-bit PRNG LSB engine
│   ├── test_api.mjs           # Automated 14-check end-to-end backend API & round-trip test suite
│   ├── .env.example           # Environment variable template (PORT, JWT_SECRET)
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── layout.tsx     # Plus Jakarta Sans + JetBrains Mono fonts & ThemeProvider
│   │   │   ├── globals.css    # Emerald/obsidian design tokens & tactile motion rules
│   │   │   └── page.tsx       # Main Studio, Auth Gate, My History & Admin Panel router
│   │   ├── components/
│   │   │   ├── auth-panel.tsx          # Login / Register card with one-click demo credential fill
│   │   │   ├── sample-cover-picker.tsx # Picsum Photos external REST API cover picker modal/drawer
│   │   │   ├── compare-slider.tsx      # Drag-to-compare & side-by-side image viewer
│   │   │   ├── history-panel.tsx       # Searchable & filterable My History view
│   │   │   ├── admin-panel.tsx         # Admin Overview, Settings, Users, Records & Audit Logs
│   │   │   ├── pixel-field-bg.tsx      # Interactive hidden-pixel canvas background
│   │   │   └── ui/                     # shadcn/ui primitives (Tabs, Button, Card, Badge, ThemeToggle)
│   │   └── lib/
│   │       └── api.ts         # Typed API client with Bearer token injection
│   └── package.json
├── docs/
│   └── screenshots/           # Verified application & admin screenshots
└── README.md
```

---

## Demo Credentials

The database automatically seeds two ready-to-use accounts on first boot:

| Role | Name | Email | Password |
| :--- | :--- | :--- | :--- |
| **Admin** | Hamza Tahir | `admin@stego.local` | `Admin@123` |
| **User** | Haseeb Khan | `haseeb@stego.local` | `User@123` |

---

## Getting Started & Verification

### Prerequisites
- **Node.js 22.5+** (tested on **Node.js 24** with built-in `node:sqlite`)

### 1. Start the Backend Server
```bash
cd backend
npm install
npm start
```
Backend runs at `http://localhost:8000` (check status at `http://localhost:8000/health`).

### 2. Start the Frontend Server
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000` in your browser.

### 3. Run Automated API & Round-Trip Tests
```bash
cd backend
node test_api.mjs
```
Runs 14 automated checks covering `/health`, registration, duplicate email `409`, JWT login, `/api/auth/me`, RBAC `403` enforcement, user suspend/reactivate, admin settings update, full `POST /encode` + `POST /decode` round-trip, record search & delete, Picsum external proxy, and audit logs.

---

## API Reference

| Method & Endpoint | Auth / Role | Purpose |
| :--- | :--- | :--- |
| `GET /health` | Public | Server, database, and STG2 engine health check |
| `POST /api/auth/register` | Public | Register a new `user` account and return JWT |
| `POST /api/auth/login` | Public | Authenticate user and return JWT + profile |
| `GET /api/auth/me` | Bearer (`user`/`admin`) | Fetch current user profile and public system settings |
| `POST /encode` | Bearer (`user`/`admin`) | Embed `secret` inside `cover` (`multipart/form-data`) → `stego.png` + PSNR/record headers |
| `POST /decode` | Bearer (`user`/`admin`) | Recover hidden image from `stego` (`multipart/form-data`) → `recovered.png` |
| `GET /api/records` | Bearer (`user`/`admin`) | Search/filter current user's operation history (`?search=&operation=`) |
| `DELETE /api/records/:id` | Bearer (`user`/`admin`) | Delete a record owned by the authenticated user |
| `GET /api/external/sample-covers` | Bearer (`user`/`admin`) | Fetch curated sample covers from Picsum Photos API (with offline fallback) |
| `GET /api/external/sample-cover/:id` | Bearer (`user`/`admin`) | CORS-safe image proxy returning PNG/JPEG cover bytes |
| `GET /api/admin/overview` | Bearer (`admin`) | System KPIs and recent audit logs |
| `PUT /api/admin/settings` | Bearer (`admin`) | Update `max_upload_mb`, `maintenance_mode`, and `site_notice` |
| `GET /api/admin/users` | Bearer (`admin`) | List all users (without `password_hash`) |
| `PATCH /api/admin/users/:id` | Bearer (`admin`) | Update user `role` or `status` (blocks self-demotion/self-suspend) |
| `DELETE /api/admin/users/:id` | Bearer (`admin`) | Delete user account (cascades `stego_records`) |
| `GET /api/admin/records` | Bearer (`admin`) | List all users' steganography records |
| `DELETE /api/admin/records/:id` | Bearer (`admin`) | Delete any record as admin |
| `GET /api/admin/audit-logs` | Bearer (`admin`) | View administrative and security audit trail |

> **Tip:** Always share or keep the generated `stego.png` as a **PNG** file. Re-saving or sending through apps that recompress to lossy JPEG will alter the least significant bits.

---

## Team Project Attribution

| Name | Registration ID | Course & Campus |
| :--- | :---: | :--- |
| **Hamza Tahir** | `225193` | Full Stack Development (`CS-301L`) — Air University, Kamra Campus |
| **Haseeb Khan** | `225199` | Instructor: **M. Fahad Qasim (Demonstrator)** · Semester: **BSCS VB (Fall 2026)** |
