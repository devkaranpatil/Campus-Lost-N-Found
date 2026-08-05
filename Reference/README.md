# Campus Lost & Found — Front-End Web Application

A modern, full-featured, interactive front-end web application for **Campus Lost & Found**, built with **Light and Dark modes**, modern glassmorphism UI, real-time search & filters, multi-step report submission, claim verification workflow, user dashboard, security desk portal, AI match suggestions, student chat system, and explicit **logout landing page navigation**.

---

## 🌟 Key Features

1. **Light & Dark Theme Modes**:
   - Built-in theme switcher with smooth CSS transitions (`#222831` Dark Obsidian vs `#F8FAFC` Light Indigo).
   - Saved in `localStorage` across user sessions.

2. **Logout Navigation Requirement**:
   - Clicking **Logout** (from sidebar, header, or settings) clears the session in `localStorage`, displays a notification toast, and automatically lands the user on the **First Landing Page** (`landing-page`).

3. **16 Integrated Single-Page Views**:
   - **First Landing Page**: Hero section, live stats, workflow guide, quick CTAs.
   - **Browse Catalog**: Live search, category filters, lost/found status toggle, grid & list view switch.
   - **Report Lost & Found**: Multi-step wizard with real-time duplicate item alert.
   - **Item Detail & Claim Modal**: High-res images, location badges, ownership verification form.
   - **Campus Interactive Map Pins**: Location hotspots (Library, Union, Gym, Science Quad).
   - **AI Vector Match Engine**: Match confidence percentages (95%, 91%, 88%).
   - **Campus Security Desk Portal**: Physical item inventory log and QR pass verification modal.
   - **Student Chat System**: Messaging drawer with finder reply simulation.
   - **Auth Pages**: Login and Sign-Up forms with pre-filled demo credentials.

---

## 📁 Project Structure

```
campus-lost-and-found/
├── index.html          # Main application HTML structure with all 16 page views
├── styles.css          # Design system, CSS variables for Light & Dark mode, animations
├── app.js              # Page router, filter logic, map pins, chat drawer, handleLogout()
├── api.js              # Modular backend integration layer (annotated for REST endpoints)
├── package.json        # Dependencies & npm build scripts
├── vite.config.js      # Vite dev server configuration
├── create-zip.js       # Automated ZIP packager script
└── README.md           # Documentation & Backend setup guide
```

---

## 🚀 How to Run Locally

### Method 1: Instant Static Preview
Simply double-click `index.html` or open it in any browser (Chrome, Edge, Firefox, Safari).

### Method 2: Vite Dev Server (Recommended)
1. Open terminal in project directory:
   ```bash
   cd campus-lost-and-found
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Launch development server:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000` in your browser.

---

## 🔌 Connecting to Your Backend (Node/Express, Django, Spring Boot, etc.)

All API calls are isolated inside `api.js`. To attach your real backend:

1. Open `api.js`.
2. Replace mock functions with real `fetch()` or `axios` calls to your REST or GraphQL server endpoints.
3. Example in `api.js`:
   ```javascript
   async getItems(filters = {}) {
     const res = await fetch('/api/v1/items?' + new URLSearchParams(filters));
     return res.json();
   }
   ```

---

## 📦 Generating the ZIP File

To package the entire project into `campus-lost-and-found.zip`:
```bash
npm run zip
```
Or run:
```bash
node create-zip.js
```
The ZIP package will be created directly in your root workspace folder.
