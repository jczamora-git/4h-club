# 4h-club

Official web platform and administrative portal for the **4-H Club Calapan City Federation** (*Head, Heart, Hands, and Health · Make the Best Better*).

## Features

### Public Website
- **Federation Overview & Core Programs (`/`, `/about`)**: Showcases the four core pillars (EduKabuhayan, EduKalinga, EduKalikasan, EduKalusugan), leadership message, and official federation details.
- **Accountless Membership Registration (`/membership/register`)**: Youth registration (ages 12–30) with minor guardian safeguards, chapter affiliation selection, and automated duplicate detection.
- **Digital Membership ID (`/membership/digital-id`)**: Email OTP verification for approved members to view and verify their `4H-{YYYYMMDD}{NNN}` digital credential and QR code.
- **Chapters & Organizational Structure (`/chapters`, `/organization`)**: Barangay chapter directory and published Federation/Chapter organizational charts with Visual Chart and Table View modes.
- **Farm Directory & Interactive Map (`/farms`, `/farms/[slug]`)**: Searchable directory and Leaflet map with location-consent and publication controls, cover photos, and farm galleries.
- **Events, News & Resources (`/events`, `/news`, `/resources`, `/search`, `/contact`)**: Community events, articles, external partner resources, and global search.

### Admin Portal (`/admin`)
- **Dedicated App Router Navigation**: Unified forest-green sidebar layout across `/admin` (Overview), `/admin/members`, `/admin/events`, `/admin/news`, `/admin/chapters`, `/admin/organization`, `/admin/farms`, `/admin/resources`, and `/admin/settings`.
- **Centralized Member Profiles (`/admin/members/[memberId]`)**: Overview, Chapter history, Officer Positions, Associated Farms, Membership History, and privacy-enforced profile photo uploads.
- **Chapter Workspaces (`/admin/chapters/[chapterId]`)**: Chapter overview, formation progress (15-member reference), member roster, applications, transfers, and chapter organizational chart.
- **Organizational Chart Management (`/admin/organization`)**: Hierarchical position editor, officer assignment/replacement with inline photo upload, and assignment history.
- **Farm Management & Interactive Location Picker (`/admin/farms`)**: Two-column Add/Edit modal with member-to-farm linking, photo gallery management, and a Leaflet + Photon location picker.

## Tech Stack
- **Framework**: Next.js 16 (App Router, Turbopack)
- **Language**: TypeScript & React 19
- **Styling**: Tailwind CSS v4 + shared `CustomSelect` (`src/components/ui/CustomSelect.tsx`)
- **Database**: Drizzle ORM with PostgreSQL (`DATABASE_URL`) or embedded PGlite (`.data/pglite`) for local development
- **Mapping**: Leaflet + OpenStreetMap tiles + configurable Photon geocoding (`NEXT_PUBLIC_GEOCODER_URL`)

## Getting Started

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env.local` and adjust values as needed. Without `DATABASE_URL`, the app uses embedded PGlite in `.data/pglite`.

3. **Run the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

4. **Available Scripts**:
   - `npm run dev` — Start Next.js development server
   - `npm run build` — Create production build
   - `npm run start` — Start production server
   - `npm run lint` — Run ESLint
   - `npx tsc --noEmit` — Run TypeScript type checking
   - `npm run db:seed:demo` — Seed demo data (`--clean` via `npm run db:seed:clean`)

## Conventions
- All standard dropdown controls must use [`CustomSelect`](src/components/ui/CustomSelect.tsx) (enforced via ESLint and documented in [AGENTS.md](AGENTS.md)).
- Never commit `.env*` (except `.env.example`) or `.data/` (local database and uploaded media).
