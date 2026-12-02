# SignCraft Dynamic Banner Configurator — Deployment & Hand-Off Guide

## 1. Quick 5-Minute Integration into Your Existing PHP / MySQL Site

1. **Create Database Tables & Default Pricing:**
   Import `php_backend/schema.sql` into your existing MySQL database (`mysql -u USER -p YOUR_DB < schema.sql`). This creates 4 clean tables (`banner_materials`, `banner_finishing_options`, `banner_settings`, `banner_orders`) pre-populated with sample materials and finishing surcharges.
2. **Connect Your Database Credentials:**
   Set environment variables (`BANNER_DB_DSN`, `BANNER_DB_USER`, `BANNER_DB_PASS`) or update the DSN credentials at the top of `api.php` and `admin_api.php`.
3. **Protect the Admin Endpoints:**
   In `admin_api.php`, wire `$_SESSION['is_admin']` to your existing site admin session check.
4. **Embed Into Your Storefront Theme:**
   Drop `index.html` markup + `styles.css` + `app.js` inside your existing PHP header/footer template (`include 'header.php'; ... include 'footer.php';`). Swap `localStorage` config loading in `app.js` for `fetch('/php_backend/api.php?action=config')` so every customer quote and checkout order is verified server-side.

## 2. Managing Pricing Without Touching Code
- **Materials & $/m² Rates:** Add or toggle materials, change `rate_per_sqm`, and control which materials permit double-sided printing.
- **Finishing Options:** Turn Hemmed Edges, Pole Pockets, or future Eyelets/Grommets on or off, supporting **flat fees**, **per-perimeter-metre**, or **per-m²** formulas.
- **Size & Upload Rules:** Update min/max Width & Height, minimum order floor, oversize alert threshold, max artwork upload size (MB), and allowed extensions directly from the Admin Panel.
