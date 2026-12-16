# Architect Kunal Mohan — Website

Pure static site: HTML + CSS + vanilla JS. **No PHP, no database, no build step.**
Fonts and the 3D engine are self-hosted, so the site makes no Google Fonts or CDN requests.

## Folder structure
```
index.html            Home: 3D hero, services, work, process, kitchen planner, consultation, contact
consultation.html     Paid consultation page (use this link in the Instagram bio)
404.html              Not-found page
.htaccess             HTTPS redirect, gzip, browser caching, security headers (Apache/cPanel)
robots.txt, sitemap.xml, favicon.svg
assets/
  css/style.css
  js/config.js        <- ALL editable settings (phone, fee, Razorpay link, socials)
  js/main.js          Nav, WhatsApp links, gallery filter, kitchen planner, forms
  js/hero3d.js        Tiny loader: fetches the 3D bundle only after the page has loaded
  js/hero3d.bundle.js 3D house scene, built from _src/ (≈146 KB gzipped)
  fonts/              Manrope + Cormorant Garamond (woff2)
  img/                Put real project photos here
```

## Deploy on GoDaddy cPanel (5 minutes)
1. cPanel → **File Manager** → open `public_html` (delete GoDaddy's default `index.html` / `default.html` if present).
2. Click **Upload** → upload `kunal-mohan-site.zip` → right-click it → **Extract**.
3. Move everything *inside* the extracted `kunal-mohan-site` folder up into `public_html`
   (select all → Move → `/public_html`). `index.html` must sit directly in `public_html`.
4. File Manager → **Settings** → tick **Show Hidden Files (dotfiles)** and confirm `.htaccess` is there.
5. cPanel → **SSL/TLS Status** → run **AutoSSL** so `https://` works (the `.htaccess` forces HTTPS).
6. Open the domain. Done.

## Before launch — checklist
- [ ] **Domain:** find & replace `https://YOUR-DOMAIN.com` in `index.html`, `consultation.html`, `sitemap.xml`, `robots.txt`.
- [ ] **Photos:** the gallery and service cards use *stock placeholder photos from Unsplash*. Replace them with Kunal's real project photos
      (export as `.webp` or `.jpg`, ~1600px wide, under ~250 KB each), put them in `assets/img/`, and change each `src="..."` in `index.html`.
      Also add `assets/img/og.jpg` (1200×630) for the WhatsApp/Facebook share preview.
- [ ] **Consultation:** in `assets/js/config.js` set `fee`, `duration`, and `razorpayLink`.
      Razorpay Dashboard → **Payment Pages** → Create → collect Name, Phone, Email → set the fee → publish → copy the `rzp.io` link.
      Until the link is set, "Pay & Book" opens WhatsApp instead; until the fee is set, the site shows "On request".
- [ ] **Address:** complete the locality / city / PIN in `index.html` (Contact section + JSON-LD at the top).
- [ ] **Map pin:** Google Maps → find the studio → Share → *Embed a map* → copy the `src` into the `<iframe>` in the Contact section.
- [ ] **Hours, service areas, email, Facebook/LinkedIn/YouTube:** marked `TODO` in `index.html` and `config.js`.
- [ ] Booking steps on `consultation.html` — confirm how the meeting link is sent.

## How the forms work (no backend)
- **Contact form** and **Kitchen Planner** open WhatsApp to +91 98734 82434 with the visitor's answers pre-filled.
- Payments go through Razorpay's hosted Payment Page, so no payment data touches this server.

## Performance notes
- First paint needs only: HTML + 1 CSS file + 2 fonts. The 3D bundle (~146 KB gzipped) loads after the page has finished loading.
- The 3D pauses when scrolled off-screen or the tab is hidden; it's skipped on "data saver" and renders a still frame for reduced-motion users.
- Phones and low-power laptops automatically get a lighter version (less grass and foliage, no bloom, smaller shadows).
- All images are lazy-loaded with fixed dimensions (no layout shift). A missing image shows a styled placeholder, not a broken icon.

## Editing the 3D scene (optional, needs Node.js)
The 3D scene source is `_src/hero3d.src.js`. After editing it:
```
cd _src
npm install      # first time only
npm run build    # writes assets/js/hero3d.bundle.js
```
Then re-upload `assets/js/hero3d.bundle.js`. You do NOT need to upload `_src/` to the server
(it's blocked by .htaccess if you do). Handy switches at the top of the file:
`PARALLAX = false` for a completely still camera; quality presets in `Q`.
Test URLs: `?mode=day`, `?q=low` / `?q=high`, `?t=9` (freeze the animation at 9 s).

## Editing later
Change text directly in the HTML. Change contact/fee/links in `assets/js/config.js`. Re-upload only the files you changed.
