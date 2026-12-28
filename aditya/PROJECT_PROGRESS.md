# ShopCraft — Project Progress & Documentation

> Detailed summary of everything designed, built, configured, and tested so far for the **ShopCraft** Android e-commerce project in `c:\docker-lamp\htdocs\ALPHA\aditya`.

---

## 1. Project Overview & Key Decisions

- **Goal:** Build a full-stack Android shopping app (**ShopCraft**) with both **buyer** and **seller** flows, backed by a local Node.js + Express + MySQL REST API.
- **Database:** Reusing existing Docker MySQL database **`alpha_db`** (tables prefixed with `shopcraft_` to avoid collisions with other tables in `alpha_db`).
- **Products:** **No `category` column** — browsing uses search (`?q=`) instead of category filter chips.
- **Currency & Tax:** **Indian Rupee (`INR` / `₹`)**, configurable tax rate via `.env` (`TAX_RATE=0.18` for 18% GST).
- **Image Storage:** Uploaded files saved locally under `shopcraft-api/uploads/`; database stores **relative paths** (e.g., `/uploads/1798190000-123456.jpg`) so the Android app can prepend `BASE_URL` cleanly for LAN dev or future HTTPS hosting.
- **Testing Strategy:** Debug on a **physical Android phone** over USB or Wi-Fi debugging (keeps memory usage low on a 16 GB RAM laptop).
- **Current Status:** **Phase 1 & Phase 2 complete.** Ready to start **Phase 3 (Android Studio Setup & Data Layer)**.

---

## 2. Roadmap & Phase Status

| Phase | Title | Status |
| :--- | :--- | :--- |
| **Phase 1** | Database & Core Product API (`localhost:5000`) | **Completed** |
| **Phase 2** | Cart, Orders & Authentication API (JWT + Transactions) | **Completed** |
| **Phase 3** | Android Studio Setup & Data Layer (MVVM, Retrofit, Room) | **Next** |
| **Phase 4** | Core Screens — Shop, Search, Product Registration & Detail | Pending |
| **Phase 5** | Shopping Flow — Cart, Checkout, Order Confirmation & Login UI | Pending |
| **Phase 6** | Testing, Error Handling, Security Cleanup & Signed APK/AAB | Pending |

---

## 3. Current Directory Structure

```text
c:\docker-lamp\htdocs\ALPHA\aditya\
├── PROJECT_PROGRESS.md            # This documentation file
└── shopcraft-api\
    ├── db.js                      # mysql2/promise connection pool
    ├── server.js                  # Express app, multer upload, product CRUD & route mounts
    ├── package.json               # Dependencies & start script
    ├── .env                       # Local environment config (gitignored, contains secrets)
    ├── .env.example               # Template environment config (safe to commit)
    ├── .gitignore                 # Ignores node_modules/, .env, uploads/* (keeps .gitkeep)
    ├── middleware\
    │   └── auth.js                # JWT verification & role guard middleware
    ├── routes\
    │   ├── auth.js                # Register, Login, Me endpoints
    │   ├── cart.js                # Cart CRUD + server-side INR/GST summary
    │   └── orders.js              # Transactional checkout & order history
    ├── sql\
    │   └── schema.sql             # Creates all 5 shopcraft_* tables in alpha_db
    └── uploads\
        └── .gitkeep               # Stores uploaded product images
```

Planned Android project location (Phase 3):
```text
c:\docker-lamp\htdocs\ALPHA\aditya\shopcraft-android\   # Package: com.example.shopcraft
```

---

## 4. Database Schema (`alpha_db`)

Defined in [schema.sql](file:///c:/docker-lamp/htdocs/ALPHA/aditya/shopcraft-api/sql/schema.sql) using `InnoDB` and `utf8mb4_unicode_ci`.

### `shopcraft_users`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `INT UNSIGNED AUTO_INCREMENT` | Primary key |
| `name` | `VARCHAR(120) NOT NULL` | Display name |
| `email` | `VARCHAR(191) NOT NULL UNIQUE` | Stored lowercased |
| `password_hash` | `VARCHAR(255) NOT NULL` | `bcryptjs` hash (10 salt rounds) |
| `role` | `ENUM('buyer', 'seller')` | Default `'buyer'` |
| `created_at` | `TIMESTAMP` | Auto-populated |

### `shopcraft_products`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `INT UNSIGNED AUTO_INCREMENT` | Primary key |
| `seller_id` | `INT UNSIGNED NULL` | FK → `shopcraft_users(id)` (`ON DELETE SET NULL`) |
| `name` | `VARCHAR(160) NOT NULL` | Product name |
| `description` | `TEXT` | Optional description |
| `price` | `DECIMAL(10, 2) NOT NULL` | Price in INR (`₹`), returned as JSON number |
| `stock` | `INT UNSIGNED NOT NULL` | Default `0` |
| `image_url` | `VARCHAR(255) NULL` | Relative path (e.g. `/uploads/...`) |
| `created_at` | `TIMESTAMP` | Auto-populated |
| `updated_at` | `TIMESTAMP` | Auto-updated on change |

### `shopcraft_cart_items`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `INT UNSIGNED AUTO_INCREMENT` | Primary key |
| `user_id` | `INT UNSIGNED NOT NULL` | FK → `shopcraft_users(id)` (`ON DELETE CASCADE`) |
| `product_id` | `INT UNSIGNED NOT NULL` | FK → `shopcraft_products(id)` (`ON DELETE CASCADE`) |
| `quantity` | `INT UNSIGNED NOT NULL` | Default `1` |
| `created_at` | `TIMESTAMP` | Auto-populated |
| `updated_at` | `TIMESTAMP` | Auto-updated on change |
| **Unique Key** | `(user_id, product_id)` | Prevents duplicate rows per user/product |

### `shopcraft_orders`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `INT UNSIGNED AUTO_INCREMENT` | Primary key |
| `user_id` | `INT UNSIGNED NOT NULL` | FK → `shopcraft_users(id)` (`ON DELETE CASCADE`) |
| `subtotal` | `DECIMAL(10, 2) NOT NULL` | Calculated server-side |
| `tax_amount` | `DECIMAL(10, 2) NOT NULL` | `subtotal * TAX_RATE` |
| `total_amount` | `DECIMAL(10, 2) NOT NULL` | `subtotal + tax_amount` |
| `status` | `ENUM('pending','confirmed','shipped','delivered','cancelled')` | Default `'confirmed'` |
| `created_at` | `TIMESTAMP` | Auto-populated |

### `shopcraft_order_items`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `INT UNSIGNED AUTO_INCREMENT` | Primary key |
| `order_id` | `INT UNSIGNED NOT NULL` | FK → `shopcraft_orders(id)` (`ON DELETE CASCADE`) |
| `product_id` | `INT UNSIGNED NOT NULL` | FK → `shopcraft_products(id)` (`ON DELETE RESTRICT`) |
| `quantity` | `INT UNSIGNED NOT NULL` | Quantity purchased |
| `unit_price` | `DECIMAL(10, 2) NOT NULL` | Price snapshot at purchase time |

---

## 5. Backend Configuration & Dependencies

### Dependencies ([package.json](file:///c:/docker-lamp/htdocs/ALPHA/aditya/shopcraft-api/package.json))
- `express` (`^4.21.2`) — HTTP server & routing
- `cors` (`^2.8.5`) — Cross-origin support
- `multer` (`^1.4.5-lts.1`) — Multipart image upload handling
- `mysql2` (`^3.12.0`) — Promise-based MySQL pool
- `dotenv` (`^16.4.7`) — Loads `.env` variables
- `bcryptjs` (`^2.4.3`) — Password hashing (pure JS, no native build tools needed on Windows)
- `jsonwebtoken` (`^9.0.2`) — JWT creation and verification

### Environment Variables ([.env.example](file:///c:/docker-lamp/htdocs/ALPHA/aditya/shopcraft-api/.env.example))
| Variable | Purpose | Local Default |
| :--- | :--- | :--- |
| `PORT` | Server port (bound to `0.0.0.0`) | `5000` |
| `DB_HOST` | MySQL host | `127.0.0.1` |
| `DB_PORT` | MySQL port | `3306` |
| `DB_USER` | MySQL user | `root` |
| `DB_PASSWORD` | MySQL password (set in `.env`, do not commit) | *(empty in example)* |
| `DB_NAME` | Target database | `alpha_db` |
| `TAX_RATE` | GST/tax multiplier (e.g., `0.18` = 18%) | `0.18` |
| `JWT_SECRET` | Secret key for signing JWTs (replace in production) | *(placeholder in example)* |
| `JWT_EXPIRES_IN` | Token lifetime | `7d` |
| `DB_ALLOW_PUBLIC_KEY_RETRIEVAL` | Optional; defaults to `true` in `db.js` for MySQL 8 without TLS. Set `false` in production with TLS. | *(unset → `true`)* |

### Database Pool ([db.js](file:///c:/docker-lamp/htdocs/ALPHA/aditya/shopcraft-api/db.js))
- Uses `waitForConnections: true`, `connectionLimit: 10`, `queueLimit: 0`.
- `decimalNumbers: true` so `DECIMAL(10, 2)` columns return as JSON numbers (e.g. `499.5`) instead of strings (`"499.50"`), matching Kotlin `Double` via Gson cleanly.
- `allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL !== 'false'` to support Docker MySQL 8 `caching_sha2_password` auth locally.

---

## 6. Complete API Endpoint Reference

Base URL (local): `http://localhost:5000` (from Android phone: `http://<LAPTOP_LAN_IP>:5000`)

### Health & Public Config
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Returns `{ status, message, currency: "INR", tax_rate }` |

### Authentication ([routes/auth.js](file:///c:/docker-lamp/htdocs/ALPHA/aditya/shopcraft-api/routes/auth.js))
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Body: `{ name, email, password, role? }` (`buyer` or `seller`, min 6-char password). Returns `201` `{ token, user }`. Returns `409` on duplicate email. |
| `POST` | `/api/auth/login` | Public | Body: `{ email, password }`. Returns `200` `{ token, user }`, or `401` on invalid credentials. |
| `GET` | `/api/auth/me` | Bearer JWT | Returns current authenticated user profile (without `password_hash`). |

### Products ([server.js](file:///c:/docker-lamp/htdocs/ALPHA/aditya/shopcraft-api/server.js))
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/products` | Public | Lists all products newest-first. Supports optional `?q=` search across `name` and `description`. |
| `GET` | `/api/products/:id` | Public | Fetches a single product by numeric ID. Returns `400` on invalid ID, `404` if missing. |
| `POST` | `/api/products` | Seller JWT | `multipart/form-data`: `name`, `description`, `price`, `stock`, optional `image`. Sets `seller_id = req.user.id`. Returns `201`. |
| `PUT` | `/api/products/:id` | Owning Seller JWT | `multipart/form-data`: updates any subset of `name`, `description`, `price`, `stock`, `image`. Deletes replaced image file. Returns `403` if another seller owns the product. |
| `DELETE` | `/api/products/:id` | Owning Seller JWT | Deletes product row and removes its image file from `uploads/`. Returns `403` if another seller owns the product. |

### Cart ([routes/cart.js](file:///c:/docker-lamp/htdocs/ALPHA/aditya/shopcraft-api/routes/cart.js))
All endpoints require `Authorization: Bearer <JWT>`. Every response returns the updated cart summary:
`{ items, currency: "INR", subtotal, tax_rate, tax_amount, total_amount }`.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/cart` | Returns current user's cart items joined with live product details & totals. |
| `POST` | `/api/cart` | Body: `{ product_id, quantity }`. Upserts item; rejects `400` if cumulative quantity exceeds `products.stock`. |
| `PUT` | `/api/cart/:productId` | Body: `{ quantity }`. Sets exact quantity; rejects `400` if `> stock`. |
| `DELETE` | `/api/cart/:productId` | Removes a single item from cart. |
| `DELETE` | `/api/cart` | Clears the user's entire cart. |

### Orders ([routes/orders.js](file:///c:/docker-lamp/htdocs/ALPHA/aditya/shopcraft-api/routes/orders.js))
All endpoints require `Authorization: Bearer <JWT>`.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/orders` | Transactional checkout (`beginTransaction` + `FOR UPDATE` row locking): checks cart is non-empty, verifies stock for every item, calculates `subtotal` / `tax_amount` / `total_amount` from DB prices, inserts `shopcraft_orders` + `shopcraft_order_items`, decrements `shopcraft_products.stock`, clears `shopcraft_cart_items`, commits. Rolls back on any error. |
| `GET` | `/api/orders` | Returns current user's order history (newest first) with nested `items`. |
| `GET` | `/api/orders/:id` | Returns a single order owned by the current user (`404` otherwise). |

---

## 7. Security & Reliability Enhancements Added

Beyond the initial reference snippet, the backend includes:
- Auto-creation of `uploads/` directory on startup.
- `multer` image-only MIME filter (`jpeg`, `jpg`, `png`, `webp`) and **5 MB** file size limit.
- Validation for required fields, non-negative prices (rounded to 2 decimals), non-negative integer stock, positive integer IDs, valid emails, and minimum 6-character passwords.
- Automatic cleanup of **orphaned** uploaded files when a `POST`/`PUT` fails validation or DB write, and cleanup of **stale** files when an image is replaced (`PUT`) or product deleted (`DELETE`).
- Server-side price & GST calculation during cart summary and checkout (never trusting client totals).
- Row-level locking (`FOR UPDATE`) inside the checkout transaction to prevent concurrent overselling.
- Seller role guard (`requireRole('seller')`) + ownership checks (`seller_id === req.user.id`) on product updates/deletes.
- Centralized Express error handler returning clean JSON `{ error: ... }` for `MulterError` and unexpected errors.

---

## 8. Issues Encountered & How They Were Fixed

| Issue | Root Cause | Fix |
| :--- | :--- | :--- |
| `curl: (7) Failed to connect to localhost:5000` | Node server wasn't running yet | Run `npm start` in Terminal 1 and keep it open |
| `curl: (3) URL rejected: Found a backslash` | PowerShell 5.1 mangled `` ` `` line continuations and `\"` escapes with `curl.exe` | Use PowerShell's native `Invoke-RestMethod` for JSON requests (and single-line `curl.exe` for `-F` multipart uploads) |
| `Access denied for user 'root'@'172.18.0.1' (using password: NO)` | `docker-lamp` MySQL requires the root password, and `.env` had `DB_PASSWORD=` empty | Set `DB_PASSWORD` in `shopcraft-api/.env` and restart `npm start` |
| `caching_sha2_password` RSA public key error | Docker MySQL 8 uses `caching_sha2_password` over non-TLS local connection | Enabled `allowPublicKeyRetrieval` in `db.js` (configurable via `DB_ALLOW_PUBLIC_KEY_RETRIEVAL`) |

---

## 9. How to Run & Verify Locally

### Terminal 1 — Start API Server
```powershell
cd c:\docker-lamp\htdocs\ALPHA\aditya\shopcraft-api
npm install
npm start
```
Expected output:
```text
ShopCraft API running at http://localhost:5000 (DB: alpha_db, TAX_RATE: 0.18)
```

### Terminal 2 — Test Phase 2 End-to-End Flow
```powershell
# 1. Register Seller
$seller = Invoke-RestMethod -Method Post -Uri "http://localhost:5000/api/auth/register" `
  -ContentType "application/json" `
  -Body '{"name":"Seller One","email":"seller@test.com","password":"secret123","role":"seller"}'

# 2. Register Buyer
$buyer = Invoke-RestMethod -Method Post -Uri "http://localhost:5000/api/auth/register" `
  -ContentType "application/json" `
  -Body '{"name":"Buyer One","email":"buyer@test.com","password":"secret123","role":"buyer"}'
$buyerHeaders = @{ Authorization = "Bearer $($buyer.token)" }

# 3. Seller creates a product (single-line curl.exe for multipart)
$product = curl.exe -s -X POST http://localhost:5000/api/products -H "Authorization: Bearer $($seller.token)" -F "name=Brass Lamp" -F "description=Handcrafted table lamp" -F "price=1200" -F "stock=5" | ConvertFrom-Json
$product

# 4. Buyer adds 2 to cart
Invoke-RestMethod -Method Post -Uri "http://localhost:5000/api/cart" `
  -Headers $buyerHeaders -ContentType "application/json" `
  -Body "{`"product_id`":$($product.id),`"quantity`":2}"

# 5. View cart summary (subtotal, 18% GST, total)
Invoke-RestMethod -Uri "http://localhost:5000/api/cart" -Headers $buyerHeaders

# 6. Place order (decrements stock 5 -> 3 and clears cart)
Invoke-RestMethod -Method Post -Uri "http://localhost:5000/api/orders" -Headers $buyerHeaders

# 7. Verify stock dropped
Invoke-RestMethod -Uri "http://localhost:5000/api/products/$($product.id)"
```

---

## 10. Prerequisites for Phase 3 (Android Setup)

Before starting Phase 3, make sure you have:
1. **Android Studio** installed (with Android SDK & Platform-Tools/`adb`).
2. **An Android phone** (Android 7.0 / API 24+) with **Developer Options → USB debugging** enabled, plus a USB data cable (or Wi-Fi debugging on Android 11+).
3. **Same Wi-Fi network** on both laptop and phone, and your laptop's **IPv4 address** from `ipconfig`.
4. **Windows Firewall rule** allowing inbound TCP port `5000` so the phone can reach `http://<LAPTOP_IP>:5000`.
5. Empty Compose project created in Android Studio at `c:\docker-lamp\htdocs\ALPHA\aditya\shopcraft-android` (`com.example.shopcraft`, Kotlin DSL, Min SDK `24`).
