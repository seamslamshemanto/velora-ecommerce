# VELORA — Full-Stack Luxury E-Commerce Store

Self-contained **Node.js + Express + SQLite** e-commerce storefront with server-side Admin authentication, image uploads, Stripe Checkout, and Nodemailer order confirmation emails.

## Quick Local Start
```bash
npm install
npm start
```
Open `http://localhost:8099` (default admin: `admin@velora.com` / `admin123`).

## Deploying for a Client (Render / Railway / VPS)
1. **Push this folder to GitHub** (`.env`, `node_modules/`, `data/`, and `public/uploads/` are already in `.gitignore`).
2. **Create a Web Service** on Render (or Railway/DigitalOcean):
   - Build command: `npm install`
   - Start command: `npm start`
   - Attach a **Persistent Disk** to `data/` (and `public/uploads/` if uploading images) so SQLite data persists across deploys.
3. **Set Environment Variables** (see `.env.example`):
   - `NODE_ENV=production`
   - `BASE_URL=https://your-client-domain.com`
   - `JWT_SECRET=<random-long-secret>`
   - `ADMIN_EMAIL=<client-admin-email>`
   - `ADMIN_PASSWORD=<strong-password>`
   - `STRIPE_SECRET_KEY=<sk_live_... or sk_test_...>`
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
4. **Client Usage:**
   - Customers visit `https://your-client-domain.com` to browse, filter, and purchase via Stripe or Cash on Delivery.
   - The client clicks the **Account** icon, logs in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`, manages products/images, and updates order statuses (`Processing` → `Shipped` → `Delivered`).
