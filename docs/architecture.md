# KhataProfit — System Architecture

This document describes the system architecture for KhataProfit, an AI-powered business management and customer ordering platform for small kirana stores. It is a design document only. It does not contain application code.

**Scope for the first version (hackathon demonstration):**

- One store.
- One React application with two route-based interfaces (`/shopkeeper/*` and `/customer/*`).
- One FastAPI backend.
- One Supabase PostgreSQL database, shared by both interfaces.
- Store-managed delivery.
- Simulated payments.
- Voice and text transaction drafts.

**Out of scope for the first version:** live GPS tracking, third-party delivery networks, demand forecasting, real payment gateways, and tax or accounting software.

---

## 1. Architecture Overview

KhataProfit has four layers:

1. **Client** — one React + Vite + TypeScript application, styled with Tailwind CSS. It contains two route-based interfaces:
   - **Shopkeeper interface** under `/shopkeeper/*`
   - **Customer interface** under `/customer/*`
2. **API layer** — one Python + FastAPI backend. It is the only component that contains business rules and financial logic.
3. **Data layer** — Supabase PostgreSQL, with Supabase Auth for identity. Only the backend reads and writes business data.
4. **External services** — an LLM API with structured output, and a multilingual speech-to-text API.

Key design rules:

- Both interfaces use the same single-page application, the same API client, the same backend, and the same inventory database.
- The browser never receives the service-role key and never writes business data directly to the database.
- AI interprets language. AI does not calculate money and does not change records.
- All financial calculations happen in deterministic backend code.
- Every stock change is written in the same database transaction as the event that caused it.
- A sale or an order completion can never be applied twice.

### 1.1 High-Level Diagram

```mermaid
flowchart TB
    subgraph Client["One React App (Vite + TypeScript + Tailwind)"]
        direction TB
        ROUTER["React Router<br/>role-based route guards"]
        SK["/shopkeeper/*<br/>products, purchases, sales,<br/>expenses, orders, reports,<br/>voice and text drafts"]
        CU["/customer/*<br/>browse, cart, orders,<br/>delivery or pickup"]
        APICLIENT["Shared API client<br/>attaches JWT,<br/>Idempotency-Key"]
        ROUTER --> SK
        ROUTER --> CU
        SK --> APICLIENT
        CU --> APICLIENT
    end

    subgraph Backend["FastAPI Backend"]
        AUTH["Authentication dependency<br/>verify JWT signature, issuer,<br/>audience, expiry"]
        ROLE["Authorization dependency<br/>role check + store scope"]
        API["REST API routes<br/>/products /purchases /sales<br/>/orders /expenses /reports /ai"]
        ORDERSVC["Order service<br/>state machine,<br/>atomic complete_order()"]
        INV["Inventory service<br/>physical, reserved,<br/>available stock"]
        FIN["Finance service<br/>WAC costing, COGS,<br/>profit, paise integers"]
        PAY["Simulated payment service<br/>no real money"]
        AI["AI service<br/>draft, validate,<br/>confirm by shopkeeper"]
        EXPIRE["Reservation expiry job<br/>server-side, pending orders only"]
    end

    subgraph Supabase["Supabase"]
        SA["Supabase Auth<br/>issues JWTs"]
        DB[("PostgreSQL<br/>shared database + RPC functions")]
        CRON["pg_cron schedule<br/>every minute"]
    end

    subgraph External["External APIs"]
        LLM["LLM API<br/>structured JSON output"]
        STT["Speech-to-text API<br/>multilingual"]
    end

    APICLIENT -->|"HTTPS + JWT"| AUTH
    AUTH --> ROLE --> API
    API --> ORDERSVC
    API --> INV
    API --> FIN
    API --> PAY
    API --> AI
    AI --> STT
    AI --> LLM
    ORDERSVC --> DB
    INV --> DB
    FIN --> DB
    PAY --> DB
    AUTH -->|"verify JWT (JWKS)"| SA
    APICLIENT -.->|"sign up / sign in"| SA
    CRON -->|"expire_pending_orders()"| DB
    EXPIRE -->|"calls same SQL function<br/>(fallback)"| DB
    APICLIENT -->|"reads own session"| SA
```

The dashed arrow is the only direct browser-to-Supabase call: sign up and sign in. The browser uses only the public anon key for Supabase Auth. It does not send business queries to Supabase.

---

## 2. Frontend: One Application, Two Interfaces

### 2.1 Why one application

The hackathon has one store and one team. One application is simpler to build, test, and deploy. It also guarantees that both interfaces share one API client, one set of TypeScript types, and one authentication session.

There are no separate `shopkeeper-app` and `customer-app` projects.

### 2.2 Routes

| Route | Interface | Who can open it |
|---|---|---|
| `/login`, `/register` | Public | Anyone |
| `/shopkeeper/*` | Shopkeeper Dashboard | Users with role `shopkeeper` |
| `/customer/*` | Customer App | Users with role `customer` |
| `/` | Redirect | Sends the user to their interface, or to `/login` |
| `*` | Not found | Anyone |

Shopkeeper routes include `/shopkeeper/dashboard`, `/shopkeeper/products`, `/shopkeeper/purchases`, `/shopkeeper/sales`, `/shopkeeper/expenses`, `/shopkeeper/orders`, `/shopkeeper/reports`, `/shopkeeper/drafts`, and `/shopkeeper/settings`. The AI agent is a panel, not a route. It opens from the "Voice Input" button in the header on every shopkeeper page and from the centre tab on phones (Section 2.10).

Customer routes include `/customer/store`, `/customer/products/:id`, `/customer/cart`, `/customer/checkout`, `/customer/orders`, and `/customer/orders/:id`.

### 2.3 Role-based routing (client side)

Route guards improve the user experience. They are not a security control.

1. On page load, the app restores the Supabase session and calls `GET /api/v1/me` to get the user's role and store from the backend.
2. A `RequireRole` wrapper checks the route group against the user's role.
   - No session: redirect to `/login`.
   - Wrong role: redirect to the user's own interface.
   - Missing profile: show an error and offer sign out.
3. The interface navigation shows only the links for the current role.
4. A shopkeeper user who opens a `/customer/*` URL is redirected. A customer user who opens a `/shopkeeper/*` URL is redirected.

The backend does not trust these checks. Section 3.4 explains backend authorization.

### 2.4 Client to backend communication

Both interfaces use the same API client module (`src/lib/api.ts`).

1. The user signs in with Supabase Auth in the browser. The Supabase JS client stores the session.
2. The API client reads the current access token and sends it as `Authorization: Bearer <token>` on every request.
3. Requests go to `BACKEND_URL` under `/api/v1/...`. For example:
   - `GET /api/v1/products`
   - `POST /api/v1/sales`
   - `POST /api/v1/orders`
   - `POST /api/v1/orders/{id}/complete`
   - `POST /api/v1/ai/drafts/confirm`
4. FastAPI returns JSON. Errors use one shape: `{ "error": { "code": "...", "message": "...", "details": {...} } }`.
5. When a token expires, the API client refreshes it with Supabase Auth and retries the request once. If the refresh fails, the user is sent to `/login`.
6. Writes that change stock, money, orders, or payments send an `Idempotency-Key` header. The backend stores the key with the result. A repeated request returns the first result and applies nothing again.

The client may show price or total previews. The backend always recalculates and returns the saved values, and the UI replaces the preview with them.

### 2.5 Cross-origin access

- FastAPI enables CORS only for the one frontend origin.
- During development, the Vite dev server proxies `/api` to FastAPI.

### 2.6 Shopkeeper dashboard

The dashboard is the home page of the shopkeeper interface (`/shopkeeper/dashboard`). It shows store performance on one screen. The numbers in the design picture (₹12,450 sales and so on) are examples only. The dashboard shows real values from the database.

**Laptop layout (width 1024px and wider)** follows the design picture:

- **Left sidebar (240px, fixed):** the KhataProfit brand and the tagline "Shop. Manage. Grow."; navigation in this order: Dashboard, Products, Purchases, Sales, Expenses, Orders, Reports, AI Drafts, Settings; a user card at the bottom with the shopkeeper name, the role, and Sign Out.
- **Top bar:** store name, Voice Input button, notification bell, and language selector.
- **Main area:** page title "Dashboard" with the subtitle "Your store performance at a glance"; four KPI cards; then a two-column grid:
  - Left column: Sales Overview chart, then Inventory Status card.
  - Right column: Recent Orders card, then Profit Breakdown card.

**Widgets and their data.** One backend call, `GET /api/v1/reports/dashboard?period=7d`, returns all widgets. The default period is the last 7 days. The comparison period is the 7 days before that.

| Widget | What it shows | Data source |
|---|---|---|
| Total Sales | Product revenue in the period | `sum(sales.product_revenue_paise)` |
| Total Purchases | Stock bought in the period. This is not an expense. | `sum(purchases.total_paise)` |
| Net Profit | Net operating profit in the period (Section 6.2) | Product gross profit + delivery income − operating expenses |
| Total Orders | Count of orders placed in the period | `count(orders)` by `created_at` |
| Sales Overview | Daily product revenue for this week and last week | `sales` grouped by day in the store timezone |
| Recent Orders | The 5 newest orders with code, amount, status, and time | `orders` |
| Inventory Status | 5 products that need attention first: out of stock, then low stock, then the rest by available stock | `products.physical_stock − products.reserved_stock` and `low_stock_threshold` |
| Profit Breakdown | Donut chart of product profit, delivery income, and operating expenses, with net profit in the centre | Section 6.2 values for the period |

Rules:

- A product is **Low Stock** when `0 < available stock <= low_stock_threshold`. It is **Out of Stock** when available stock is 0. Otherwise it is **In Stock**. Each badge shows text and an icon, not colour alone.
- The percent change under each KPI card is `round_half_up((current − previous) × 100 / previous)`. If the previous period is 0, show "New", not a percent. If the period has no data, show ₹0 and "No data yet".
- Every widget is clickable and opens a real page: a KPI card opens Reports with the same period; an order row opens `/shopkeeper/orders/:id`; an inventory row opens the product; a profit legend item opens the matching report; each "View All" link opens its full list.
- Empty states: no products shows "Add your first product"; no orders shows "No orders yet". Loading shows skeleton blocks. A failed request shows an error message with a Retry button.
- The notification bell lists items that need action, computed from existing data: `pending` orders, low-stock products, and `pending` AI drafts. It uses no separate table.

### 2.7 Responsive design

The same pages work on mobile phones and laptops. Build mobile-first: base styles target a small phone, and wider layouts add columns.

| Width | Layout |
|---|---|
| below 640px (phone) | One column. KPI cards in a 2×2 grid. Charts are full width. The sidebar becomes a bottom tab bar: Dashboard, Orders, Voice Input (centre), Products, More. "More" opens a sheet with Purchases, Sales, Expenses, Reports, AI Drafts, Settings, user, and Sign Out. Tables become card lists. |
| 640px to 1023px (tablet) | KPI cards in one row. The sidebar is a slide-in drawer opened from a menu button. Content is one column. |
| 1024px and wider (laptop) | Fixed sidebar. 4 KPI cards in one row. Two-column widget grid as in the design picture. |

Mobile rules:

- Touch targets are at least 44×44 px. Number inputs use the right keyboard (`inputmode="decimal"` for quantity and price).
- The page never scrolls sideways. Wide tables show as stacked cards on small screens.
- The microphone works on mobile browsers only over HTTPS. The browser asks for microphone permission only after the user taps the microphone button.
- The bottom tab bar stays visible while the user scrolls. The Voice Input panel opens as a full-height sheet on phones and as a side panel on laptops.
- Layout follows the device text size and zoom. Text is never cut off to fit a fixed height.

### 2.8 Colour theme: general store palette

The theme uses warm, natural colours of a kirana store: cream paper, leaf green, turmeric, clay, and grain brown. **No blue is used** in the interface, charts, icons, or badges. The blue in the design picture is replaced with the tokens below.

| Token | Hex | Use |
|---|---|---|
| `background` | `#FAF6EC` | Page background (warm cream) |
| `surface` | `#FFFDF7` | Cards, sidebar panels, sheets |
| `border` | `#E6DBC6` | Card borders, dividers |
| `ink` | `#2B2720` | Main text |
| `ink-muted` | `#6E6455` | Secondary text |
| `primary` | `#2F6B3A` | Active navigation, primary buttons (deep leaf green) |
| `primary-hover` | `#25562E` | Hover and pressed state |
| `accent` | `#D98A2B` | Turmeric: highlights, "Preparing" chip, chart series 2 |
| `success` | `#3E7D3A` | Completed, In Stock |
| `warning` | `#B86A12` | Low Stock, cash pending |
| `danger` | `#B23A2E` | Clay red: errors, Out of Stock, cancel |
| `chart-1` to `chart-4` | `#2F6B3A`, `#D98A2B`, `#B23A2E`, `#7A5C3E` | Chart lines, bars, and donut segments |

Rules:

- These values live in one Tailwind theme file (`tailwind.config.js`). Components use token names, never raw hex values.
- Dark mode is not in the first version. Do not show a theme toggle button until dark mode exists (Section 2.11).
- Status chips and chart legends always include text and, where useful, an icon. Colour is never the only signal.
- Text contrast is at least 4.5:1 against its background.

### 2.9 Multilingual text and speech

The app supports several languages in three places: interface text, store content, and speech.

**Languages in the first version:** English (`en`), Hindi (`hi`), Marathi (`mr`), Telugu (`te`), Tamil (`ta`), and Kannada (`kn`).

1. **Interface text (UI language).**
   - All visible text comes from locale files in `src/i18n/` (`en.json`, `hi.json`, and so on). No text is hard-coded in components.
   - The language selector is in the top bar on laptops and in "More" on phones. A change applies at once without a page reload.
   - The default language is `profiles.preferred_language`, then the browser language if it is supported, then English. The choice is saved with `PATCH /api/v1/me`.
   - Numbers, currency, and dates use `Intl` formatters for the chosen locale with Indian digit grouping (₹12,450). Amounts are still stored and calculated in paise.
   - A missing translation key shows the English text. Text is never blank.

2. **Store content.**
   - Products keep `name` in the store's main language. `products.name_i18n` (JSONB) holds optional translations, for example `{"hi": "चावल", "te": "బియ్యం"}`. The customer interface shows the translation for the customer's language and falls back to `name`.
   - The shopkeeper can type a translation or ask the AI agent to suggest one. A suggestion is a draft and is saved only after the shopkeeper confirms it.
   - Order status, badges, buttons, and messages are UI text, so they follow the UI language. Free text such as notes and addresses stays in the language it was written in.

3. **Speech input.**
   - The speech-to-text API receives an optional language hint from the current UI language, or `auto` to detect the language.
   - Mixed-language speech (for example Hindi with English product names) is allowed. The transcript is kept as spoken and sent to the LLM unchanged.
   - Every draft stores the detected `language`. The transcript is shown in the original language, and the shopkeeper can edit it before sending.

### 2.10 Voice Input and the AI agent panel

The "Voice Input" button in the top bar opens the AI agent. The button is on every shopkeeper page, and phones also have the centre tab.

1. Tapping Voice Input opens the agent panel. The panel has a microphone button, a text box, a language hint, and a list of recent drafts.
2. The shopkeeper taps the microphone and speaks. The audio goes to `POST /api/v1/ai/transcribe`. The transcript appears in the panel and can be edited.
3. The shopkeeper sends the transcript. The backend creates a draft (`POST /api/v1/ai/drafts`). The agent replies in the UI language with one draft card, for example "Expense draft: ₹450 for electricity" or "Note draft: Call the milk supplier on Monday".
4. Each draft card has **Confirm** and **Discard**. Purchase, sale, and expense drafts open the normal form pre-filled. Note drafts are saved as notes with one tap.
5. Recent drafts stay available in the AI Drafts page (`/shopkeeper/drafts`). A draft stays `pending` until it is confirmed or discarded.
6. If speech or the LLM fails, the panel keeps the text, shows the error, and offers Retry. The user can always type instead.

The backend handling of an agent request is in Section 8.5.

### 2.11 Every control works

The dashboard must not contain placeholder controls.

- Every navigation item opens a real page: Dashboard, Products, Purchases, Sales, Expenses, Orders, Reports, AI Drafts, and Settings.
- Every button, link, clickable card, and icon does something useful. There are no "coming soon" buttons and no disabled items without a visible reason.
- Header controls: store name (the first version has one store, so this is a plain label, not a dropdown; a dropdown appears only when a second store exists), Voice Input (opens the agent), bell (lists pending orders, low-stock products, and pending drafts), language selector (changes the UI language), and user menu (language, Sign Out).
- There is no theme toggle in the first version, because there is one warm light theme (Section 2.8).
- Settings (`/shopkeeper/settings`) holds the store name, phone, address, delivery enabled, delivery fee, default low-stock threshold, and preferred language. Each field saves through the backend with validation.

---

## 3. Backend and Supabase Security

### 3.1 Authentication vs authorization

These are two different jobs.

- **Authentication** answers: *Who is this user?* Supabase Auth issues a signed JWT. FastAPI verifies it. The result is a trusted user ID.
- **Authorization** answers: *May this user do this action on this data?* FastAPI checks the user's role, the store, and the ownership of the record before every read or write.

A valid token proves identity. It does not grant access to any action by itself.

### 3.2 Keys and where they live

| Key | Location | Purpose |
|---|---|---|
| `SUPABASE_URL` | Frontend and backend | Project endpoint. Not secret. |
| `SUPABASE_ANON_KEY` | Frontend and backend | Public key. Used by the browser only for Supabase Auth. |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend only | Full database access. Never sent to the browser, never put in frontend environment variables, never returned in API responses or logs. |
| `SUPABASE_JWT_SECRET` or JWKS URL | Backend only | Used to verify JWT signatures. |
| `AI_API_KEY`, `SPEECH_API_KEY` | Backend only | External API access. |

### 3.3 Service-role key and RLS

The service-role key bypasses Row Level Security (RLS). RLS policies do not apply to queries made with this key. A query sent with the service-role key can read and write every row in every table, regardless of policies.

This has two consequences:

1. **RLS protects direct client access.** RLS is enabled on all tables so that a browser using the anon key cannot read or change data it should not see. This is a safety net for direct Supabase access only.
2. **RLS does not protect backend queries.** Because FastAPI uses the service-role key, FastAPI must enforce authorization itself on every operation. No backend query may rely on RLS to filter rows.

### 3.4 Backend authorization on every operation

Every business endpoint uses the same dependency chain:

1. **Authentication dependency**
   - Read the `Authorization: Bearer <token>` header.
   - Verify the JWT signature with the project's public keys (JWKS from Supabase Auth).
   - Verify `iss` equals the project's issuer URL (`https://<project>.supabase.co/auth/v1`).
   - Verify `aud` equals `authenticated`.
   - Verify `exp` is in the future and `nbf` (if present) is in the past. Allow a small clock skew of at most 60 seconds.
   - Reject tokens with wrong algorithm (only the expected algorithm is accepted), missing claims, or invalid signature.
   - Result: a trusted `user_id` from the `sub` claim.
2. **Profile and role dependency**
   - Load `profiles` for `user_id`.
   - The role (`shopkeeper` or `customer`) and the `store_id` come from the database, not from the token or the request body.
3. **Route role check**
   - Shopkeeper routes require role `shopkeeper`.
   - Customer routes require role `customer`.
4. **Data scoping**
   - Every query on store data includes `store_id = current_store_id`.
   - Every customer query includes `customer_id = current_customer_id`.
   - Record IDs from the request are always checked against the owner after loading, inside the transaction.
   - The backend never accepts a `store_id`, `customer_id`, price, total, or stock value from the client as trusted input.

Authorization applies to reads too. For example, a customer reading an order gets `404` if the order belongs to another customer.

RLS policies still exist as a second layer for any accidental direct access with the anon key. They repeat the same rules (own profile, own orders, own store), but they are never described as protection for backend service-role queries.

### 3.5 Database access patterns

- All business writes go through FastAPI using the service-role key, after the checks in Section 3.4.
- Multi-step changes run inside one PostgreSQL function (RPC) or one transaction. If a step fails, all steps roll back.
- Constraints support the rules:
  - **Stock:** `CHECK (physical_stock >= 0)`, `CHECK (reserved_stock >= 0)`, `CHECK (reserved_stock <= physical_stock)` on `products`.
  - **Positive quantities:** `CHECK (quantity > 0)` on `order_items`, `purchase_items`, and `sale_items`. On `stock_ledger`, `CHECK (physical_delta <> 0 OR reserved_delta <> 0)` so every ledger row changes something. Deltas are signed, so they can be negative. The ledger deltas must match the related item quantity: `physical_delta = +quantity` for a purchase, `physical_delta = -quantity` for a counter sale, `reserved_delta = +quantity` for `order_reserve`, and both deltas `-quantity` for `order_commit`.
  - **Non-negative money:** `CHECK (price_paise >= 0)` and `CHECK (cost_paise >= 0)` on `products`; `CHECK (unit_price_paise >= 0)`, `CHECK (unit_cost_paise >= 0)`, `CHECK (line_total_paise >= 0)`, and `CHECK (cogs_paise >= 0)` on `purchase_items`, `sale_items`, and `order_items` where the column exists; `CHECK (delivery_fee_paise >= 0)` and `CHECK (total_paise >= 0)` on orders; `CHECK (amount_paise >= 0)` on expenses and payments.
  - **Valid statuses and types** (`CHECK ... IN (...)`):
    - `orders.status IN ('pending', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'completed', 'rejected', 'cancelled', 'expired')`
    - `orders.payment_status IN ('unpaid', 'simulated_paid', 'simulated_void')`
    - `orders.fulfillment_type IN ('delivery', 'pickup')`
    - `orders.payment_method IN ('simulated_upi', 'cash_on_delivery', 'cash_on_pickup')`
    - `order_items.reservation_status IN ('reserved', 'committed', 'released')`
    - `payments.status IN ('simulated_paid', 'simulated_cash_collected', 'simulated_void')`
    - `sales.source IN ('counter', 'order')`
    - `stock_ledger.reason IN ('purchase', 'sale', 'order_reserve', 'order_commit', 'order_release', 'expiry_release', 'adjustment')`
  - **One ledger event per order item and event type.** Partial unique indexes on `stock_ledger (reference_type, reference_id)` for `reference_type = 'order_item'`:
    - `WHERE reason = 'order_reserve'` — one reservation row per order item.
    - `WHERE reason = 'order_commit'` — one commit row per order item.
    - `WHERE reason IN ('order_release', 'expiry_release')` — one release row per order item, whatever the cause.
  - **One sale per order:** `orders.sale_id UNIQUE`, and `sales.order_id UNIQUE` where `order_id IS NOT NULL`.
  - **One active payment confirmation per order:** partial unique index on `payments (order_id) WHERE status IN ('simulated_paid', 'simulated_cash_collected')`.
  - **Idempotency for all financial and inventory writes:** unique `(user_id, endpoint, key)` on `idempotency_keys`. The saved response is written in the same transaction as the business write. Purchases, counter sales, expenses, stock adjustments, order placement, pay, confirm-cash, reject, cancel, complete, and AI draft confirm all require an `Idempotency-Key`. A repeated key returns the stored response and performs no new write.
  - Foreign keys on all relations.

### 3.6 Main database tables

| Table | Purpose | Key fields |
|---|---|---|
| `profiles` | Profile linked to `auth.users` | `id`, `role`, `store_id`, `full_name`, `phone`, `preferred_language` |
| `stores` | Store details (one row for the demo) | `id`, `name`, `address`, `phone`, `delivery_enabled`, `delivery_fee_paise` |
| `products` | Catalog, stock, and current cost | `id`, `store_id`, `name`, `name_i18n` (JSONB, optional translations), `category`, `unit` (`piece`, `kg`, `litre`, ...), `price_paise`, `cost_paise`, `physical_stock`, `reserved_stock`, `low_stock_threshold`, `is_active` |
| `stock_ledger` | Append-only record of every stock change | `id`, `product_id`, `physical_delta`, `reserved_delta`, `reason` (`purchase`, `sale`, `order_reserve`, `order_commit`, `order_release`, `expiry_release`, `adjustment`), `reference_type` (`order_item`, `purchase_item`, `sale_item`, `adjustment`), `reference_id`, `created_at` |
| `purchases` / `purchase_items` | Stock bought from suppliers | `purchases.total_paise`; items with `quantity`, `unit_cost_paise`, `line_total_paise` |
| `sales` / `sale_items` | Product sales from counter and completed orders | `sales.source` (`counter`, `order`), `order_id` (unique when from an order), `product_revenue_paise`, `total_cogs_paise`; items with `quantity`, `unit_price_paise`, `line_total_paise`, `unit_cost_paise` (snapshot), `cogs_paise` |
| `expenses` | Operating expenses | `category`, `amount_paise`, `note`, `expense_date` |
| `customers` | Customer details linked to auth user | `user_id`, `name`, `phone`, `default_address` |
| `orders` / `order_items` | Customer orders and their reservations | `customer_id`, `fulfillment_type` (`delivery`, `pickup`), `status`, `payment_method`, `payment_status`, `items_subtotal_paise`, `delivery_fee_paise`, `total_paise`, `delivery_address`, `expires_at`, `sale_id`; items with `quantity`, `unit_price_paise`, `line_total_paise`, `cost_snapshot_paise`, `reservation_status` (`reserved`, `committed`, `released`) |
| `payments` | Simulated payment records | `order_id`, `method`, `amount_paise`, `status` (`simulated_paid`, `simulated_cash_collected`, `simulated_void`), `simulated_reference`, `created_at` |
| `ai_drafts` | AI drafts before shopkeeper confirmation | `user_id`, `intent` (`purchase`, `sale`, `expense`, `note`), `payload` (JSON), `language`, `status` (`pending`, `confirmed`, `rejected`), `created_at` |
| `notes` | Spoken or typed shopkeeper notes | `id`, `store_id`, `created_by`, `title`, `text`, `language`, `source` (`voice`, `text`), `ai_draft_id`, `created_at` |
| `idempotency_keys` | One row per write key | `key`, `user_id`, `endpoint`, `response_body`, `created_at` |

**Units:** all money columns end in `_paise` and are `BIGINT` integers. All quantity columns are `NUMERIC(12,3)` so products sold by weight or volume (kilograms, litres) use fractional values, for example `1.250 kg`. Quantities are passed in API payloads as decimal strings and handled in Python with `Decimal`.

**`order_items.reservation_status` lifecycle:**

| Status | Set when | Stock meaning |
|---|---|---|
| `reserved` | Order is placed | `reserved_stock` includes this item quantity. |
| `committed` | `complete_order()` commits stock and creates the sale | Reserved stock was released and physical stock was reduced by this item quantity. |
| `released` | `release_order_reservation()` on reject, cancel, or expiry | Reserved stock was released. Physical stock did not change. |

Allowed transitions are only `reserved → committed` and `reserved → released`. No status can be set twice, and `committed` and `released` are final.

How this prevents duplicate release or commitment:

1. Every transition runs a guarded update: `UPDATE order_items SET reservation_status = ... WHERE id = ... AND reservation_status = 'reserved'`. The function checks that exactly one row changed for each item. If zero rows change, the item was already committed or released, so the function stops without touching stock.
2. Once an item is `committed`, a release can no longer find a `reserved` row. Once an item is `released`, a commit can no longer find a `reserved` row.
3. The partial unique indexes on `stock_ledger` (Section 3.5) add a database-level guard. A second commit or release row for the same order item is rejected even if application logic has a bug.
4. `orders.status` is locked with `SELECT ... FOR UPDATE` and checked in the same transaction, so two concurrent complete, cancel, or expiry requests run one after the other. The second one sees the new status and stops.

---

## 4. Inventory Consistency

### 4.1 Three stock quantities

Each product has two stored values and one derived value:

| Quantity | Stored | Meaning |
|---|---|---|
| **Physical stock** | `products.physical_stock` | Goods on the shelf that the store still physically owns. |
| **Reserved stock** | `products.reserved_stock` | Goods promised to open customer orders that are not yet handed over. Still on the shelf, still owned by the store. |
| **Available stock** | Computed | `available stock = physical stock − reserved stock`. The amount that can be sold at the counter or reserved by a new order. |

Rules:

- All three are always ≥ 0.
- `reserved stock ≤ physical stock` is enforced by a database constraint.
- The shopkeeper dashboard shows physical, reserved, and available stock.
- The customer interface shows available stock only. Products with available stock 0 show as "out of stock".
- A counter sale or a new order reservation may use available stock only.
- The database enforces these values with constraints and row locks. Code alone is not trusted.

### 4.2 Stock changes per event

| Event | Physical stock | Reserved stock | Ledger reason |
|---|---|---|---|
| Purchase recorded | Increase by quantity | No change | `purchase` |
| Counter sale recorded | Decrease by quantity | No change | `sale` |
| Order placed (pending) | **No change** | **Increase** by order quantity | `order_reserve` |
| Order completed | **Decrease** by order quantity | **Decrease (release)** by the same order quantity | `order_commit` |
| Order rejected, cancelled, or expired | No change | **Decrease (release)** by order quantity | `order_release` or `expiry_release` |
| Stock adjustment (damage, wastage, count correction) | Increase or decrease | No change | `adjustment` |

When an order is placed, physical stock does not change. The goods are still on the shelf. Only reserved stock increases. When the order is completed, the goods leave the store: physical stock decreases and the same reservation is released. Reserved stock is not released twice. The `order_items.reservation_status` field (Section 3.6) tracks each item as `reserved`, `committed`, or `released` and blocks any second change.

### 4.3 Atomicity

Every operation that changes stock runs as one atomic transaction (a PostgreSQL function called through Supabase RPC):

1. Lock the affected `products` rows with `SELECT ... FOR UPDATE` in a fixed order (by product ID) to avoid deadlocks between two concurrent orders.
2. Check the business rule using the locked values, for example `available stock >= requested quantity`.
3. Update `physical_stock` and `reserved_stock`.
4. Insert `stock_ledger` rows.
5. Insert or update the business record (sale, order, purchase, payment link).
6. Commit.

If any step fails, the whole transaction rolls back. There is no state where stock changed but the sale or order did not.

---

## 5. Orders, Completion, and Reservation Expiry

### 5.1 Order status flow

```text
pending ──accept──> accepted ──> preparing ──> ready ──┬──> completed (pickup)
   │                                                     └──> out_for_delivery ──> completed (delivery)
   ├──reject (shopkeeper, pending only)──> rejected
   ├──cancel (customer, pending only)──> cancelled
   ├──cancel (shopkeeper, accepted / preparing / ready / out_for_delivery)──> cancelled
   └──expiry job (pending only)──> expired
```

Only `pending` orders can be rejected, cancelled by the customer, or expired. Once an order is accepted, only the shopkeeper can cancel it. A completed order cannot change status.

### 5.1.1 Shopkeeper cancellation of accepted orders

A shopkeeper can cancel an order in `accepted`, `preparing`, `ready`, or `out_for_delivery`. A shopkeeper uses `reject` for `pending` orders and `cancel` for accepted and later orders.

On shopkeeper cancellation:

1. The backend checks the role is `shopkeeper` and the order belongs to the shopkeeper's store.
2. The order row is locked. The current status must be one of `accepted`, `preparing`, `ready`, or `out_for_delivery`.
3. The order is set to `cancelled` with `cancelled_at`, `cancelled_by = 'shopkeeper'`, and a required reason note.
4. `release_order_reservation(order_id, ...)` runs in the same transaction (Section 5.4): reserved stock is released, physical stock does not change, and each order item moves from `reserved` to `released`.
5. If a simulated payment exists, the payment service marks it `simulated_void` and `orders.payment_status = 'simulated_void'` in the same transaction. This is not a real refund (Section 7).

Cancellation is blocked for `completed` orders with `INVALID_ORDER_STATE`. A repeated cancel request returns the existing cancelled order and does not release stock again.

### 5.2 Placing an order

One transaction:

1. Re-read every product with `FOR UPDATE`. Check `is_active` and `available stock >= quantity`.
2. Recalculate each line total, the items subtotal, the delivery fee (from the store setting, for delivery orders only), and the total. Ignore any amount sent by the client.
3. Create the order with status `pending`, `payment_status = 'unpaid'`, and `expires_at = now() + reservation window` (for example 30 minutes).
4. Create `order_items` with `reservation_status = 'reserved'`. Increase `reserved_stock` for each product and write `order_reserve` ledger rows with `reference_type = 'order_item'`, `reference_id = order_item.id`, `physical_delta = 0`, and `reserved_delta = +quantity`.
5. If any check fails, roll back and return `OUT_OF_STOCK` or `PRODUCT_INACTIVE`.

### 5.3 Completing an order: one atomic operation

Order completion is one backend operation: `POST /api/v1/orders/{id}/complete`, implemented as a single PostgreSQL function `complete_order(order_id, actor_user_id)` in one transaction. The UI never performs completion in several separate calls.

Steps inside the function:

1. Lock the order row (`SELECT ... FOR UPDATE`).
2. **Verify state.** Allowed current statuses: `ready` (pickup) or `out_for_delivery` (delivery). If the order is already `completed`, return the existing result without any change (duplicate completion is a no-op). Any other status is rejected with `INVALID_ORDER_STATE`.
3. **Verify payment status.** `orders.payment_status` must be `simulated_paid` (Section 7). For `simulated_upi`, the customer simulated the payment before the order was accepted. For `cash_on_delivery` and `cash_on_pickup`, the shopkeeper must first confirm simulated cash collection at handover with `POST /orders/{id}/confirm-cash` (Section 7.2). Completion never creates or changes payment rows. If payment is not confirmed, reject with `PAYMENT_NOT_CONFIRMED` and tell the shopkeeper to confirm cash first.
4. **Verify the reservation exists.** For each order item, confirm `reservation_status = 'reserved'` and confirm the product's `reserved_stock >= quantity`. If an item is already `released`, abort with `RESERVATION_MISSING`. If an item is already `committed`, abort with `INVALID_ORDER_STATE`. Neither case changes stock.
5. **Commit stock exactly once.** Lock products in product-ID order. For each item:
   - Set `reservation_status = 'committed'` with the guarded update `WHERE reservation_status = 'reserved'`. Check that exactly one row changed for each item.
   - `physical_stock -= quantity`
   - `reserved_stock -= quantity`
   - Insert one ledger row with `reason = 'order_commit'`, `reference_type = 'order_item'`, `reference_id = order_item.id`, `physical_delta = -quantity`, `reserved_delta = -quantity`. The partial unique index on `order_commit` rejects a second commit row for the same item.
6. **Create the corresponding sale exactly once.**
   - Insert one `sales` row with `source = 'order'` and `order_id = order.id`.
   - Insert `sale_items` with `unit_cost_paise = product.cost_paise` at this moment (cost snapshot, Section 6).
   - Compute `cogs_paise` per item and `product_revenue_paise` for the sale.
   - `orders.sale_id` has a `UNIQUE` constraint, so a second sale for the same order fails at the database level.
7. **Update order state consistently.** Set order status to `completed`, `completed_at = now()`, and `sale_id`. The payment row already exists (step 3), so `payment_status` stays `simulated_paid`. If the payment method is cash, the `simulated_cash_collected` record from `confirm-cash` is the proof that the shopkeeper confirmed handover payment.
8. **Idempotency.** The endpoint also accepts an `Idempotency-Key`. A repeated call returns the saved response. Steps 1, 2, and 4 also guarantee that a second completion attempt sees `completed` or a non-`reserved` item and does nothing.

If any step fails, the entire transaction rolls back. Stock and sales can never be partly updated.

### 5.4 Rejection, cancellation, and expiry release

Reject, customer cancel, shopkeeper cancel, and expiry all use one SQL function `release_order_reservation(order_id, allowed_statuses, new_status, release_reason)`:

1. Lock the order row (`SELECT ... FOR UPDATE`).
2. Check the current status is in the allowed set:
   - Expiry: `pending` only.
   - Customer cancel: `pending` only.
   - Shopkeeper reject: `pending` only.
   - Shopkeeper cancel: `accepted`, `preparing`, `ready`, or `out_for_delivery` only.
   - If the order already has the requested final status, return it unchanged. If the order is `completed`, abort with `INVALID_ORDER_STATE`.
3. For each order item, run the guarded update `UPDATE order_items SET reservation_status = 'released' WHERE id = ... AND reservation_status = 'reserved'`.
   - If exactly one row changes, release that item's reserved stock in step 4.
   - If zero rows change, the item is already `committed` or `released`. If it is `committed`, abort with `INVALID_ORDER_STATE`. If it is `released`, skip it. It is never released twice.
4. Lock products in product-ID order. For each item moved in step 3, `reserved_stock -= quantity`. Physical stock does not change.
5. Write one ledger row per released item with `reason = 'order_release'` (reject or cancel) or `'expiry_release'` (expiry), `reference_type = 'order_item'`, `reference_id = order_item.id`, `physical_delta = 0`, `reserved_delta = -quantity`. The partial unique index allows only one release row per order item.
6. Set the order status (`rejected`, `cancelled`, or `expired`), `cancelled_at` where relevant, and `cancelled_by` (`customer`, `shopkeeper`, `system`).
7. If a simulated payment exists for the order, call the payment service's void step in the same transaction: the payment row becomes `simulated_void` and `orders.payment_status = 'simulated_void'`. This is not a real refund. See Section 7.2.

This function never runs for `completed` orders. The guarded `reservation_status` update and the ledger indexes make a duplicate release or a release after commit impossible.

### 5.5 Reservation expiry mechanism

Reservation expiry is server-side only. The client never decides that an order expired.

- The source of truth is `orders.expires_at` (set only for `pending` orders) and the order status in the database.
- A PostgreSQL function `expire_pending_orders()` runs on a schedule through `pg_cron` every minute.
- For each order it calls `release_order_reservation(order_id, ['pending'], 'expired', 'expiry_release')`.
- Because the query filters on `status = 'pending'`, it can never release stock from an accepted, completed, rejected, or cancelled order. The status is re-checked inside the locked transaction.
- The function is idempotent. A crash or overlap between two runs cannot release a reservation twice.
- Fallback: if `pg_cron` is not available, a FastAPI background loop calls the same SQL function with the service-role key every 60 seconds. The SQL function is identical, so behaviour does not change. The demo has one backend instance.
- Every order operation (accept, reject, cancel, complete) re-checks `status` and `expires_at` inside its own transaction. A late request on an expired order gets `ORDER_EXPIRED`.

---

## 6. Financial Accounting and Historical Cost

Financial logic is deterministic backend code. AI and clients are never trusted with money.

### 6.1 Money and quantity rules

- All money is stored and calculated in **integer paise** (`BIGINT`). No floating-point money.
- Quantities are `NUMERIC(12,3)` and handled with `Decimal`. Fractional quantities such as `0.750 kg` or `1.500 litre` are fully supported.
- **One rounding rule for all money:** `ROUND_HALF_UP` to the nearest paise. In Python this is `Decimal.quantize(Decimal('1'), rounding=ROUND_HALF_UP)`. Never build `Decimal` values from floats. Convert API input strings directly with `Decimal(str_value)`.
- **Consistent Decimal arithmetic:**
  - Quantities and unit prices are `Decimal` values. Multiply at full precision.
  - Round once per line, and only at the final money value of that line. Do not round intermediate factors.
  - `line_total_paise = round_half_up(quantity × unit_price_paise)`.
  - `items_subtotal_paise = sum(line_total_paise)` of the rounded lines. Do not round the sum again.
  - `total_paise = items_subtotal_paise + delivery_fee_paise − discount_paise` (all already integers).
  - COGS uses the same rule: `cogs_paise = round_half_up(quantity × unit_cost_paise)` per line, and `total_cogs_paise` is the sum of the rounded line values.
- Server-side prices:
  - Customer orders use `products.price_paise` from the database at order time. Client prices are ignored.
  - Counter sales use the price entered by the shopkeeper, validated as a non-negative integer in paise.
- The backend recalculates every line total, subtotal, fee, and total. Client-supplied totals are ignored.

### 6.2 Accounting categories

| Category | How it is computed | Where it is stored |
|---|---|---|
| **Product revenue** | Sum of `line_total_paise` of sale and order items, excluding delivery fees | `sales.product_revenue_paise` |
| **Cost of goods sold (COGS)** | Sum of `quantity × unit_cost_paise` (snapshot) for each sale item | `sales.total_cogs_paise`, `sale_items.cogs_paise` |
| **Product gross profit** | `product gross profit = product revenue − COGS` | Computed in reports |
| **Delivery income** | `delivery_fee_paise` of completed delivery orders only | `orders.delivery_fee_paise` |
| **Operating expenses** | Sum of `expenses.amount_paise` for the period | `expenses` |
| **Net operating profit** | `net operating profit = product gross profit + delivery income − operating expenses` | Computed in reports |

Rules that prevent double counting:

- A delivery fee is **not** part of product revenue. It appears in `orders.delivery_fee_paise` and enters accounting once, as delivery income, when the order is completed. Sales created from orders store product revenue only.
- A purchase is not an expense. A purchase adds stock and sets the product's cost price. Its cost becomes an expense (COGS) only when the goods are sold.
- Counter sales and completed order sales are both in the `sales` table, so one report covers both channels.

### 6.3 Cost price

Each product stores `cost_paise`, the cost price of one unit: the price paid in the last purchase. The app does not average costs.

- The shopkeeper can also set the cost price by hand in the product form.
- When a purchase is recorded, for each item: `cost_paise = unit_cost_paise` of that purchase item. If one purchase has two items of the same product, the last item sets the cost price.
- The purchase, the stock increase, the purchase ledger row, and the cost price update happen in one transaction.
- `cost_paise` is stored as an integer number of paise.
- Stock adjustments do not change `cost_paise`.

### 6.4 Cost snapshot and historical accuracy

- When a sale item is created (counter sale immediately, order sale at completion), the backend copies the product's current `cost_paise` into `sale_items.unit_cost_paise`. That value is the cost snapshot.
- `sale_items.cogs_paise = round_half_up(quantity × unit_cost_paise)` is also saved in the same row, using the same rounding rule.
- Profit reports read the saved snapshots. They never use the current product cost for past sales.
- A later purchase that changes `cost_paise` does not change any past sale item or any past report. Historical profit stays the same. There is no update path that rewrites `sale_items.unit_cost_paise` or `sale_items.cogs_paise`.
- Stock adjustments that write off goods record their cost as an operating expense or a wastage expense (using the snapshot `cost_paise` at adjustment time). They do not rewrite sale COGS.

### 6.5 Worked example

A customer orders 2.500 kg of rice at ₹80 per kg. Delivery fee is ₹20.

- `product revenue = round_half_up(2.500 × 8000) = 20000 paise` (₹200)
- `delivery fee = 2000 paise` (₹20). Total charged: `22000 paise` (₹220).
- Suppose `cost_paise = 6000` (₹60/kg) at completion. Snapshot = 6000.
- `COGS = round_half_up(2.500 × 6000) = 15000 paise` (₹150).
- `product gross profit = 20000 − 15000 = 5000 paise` (₹50).
- Later, a purchase sets `cost_paise` to 7000. This order's saved snapshot stays 6000, so its gross profit stays ₹50.
- With operating expenses of ₹30 for the day: `net operating profit = 50 + 20 − 30 = ₹40` (4000 paise).

### 6.6 Period reports

- Reports are computed by SQL over transaction dates in the store's timezone.
- No profit value is stored as a mutable column that could get out of sync. Sales store the source values (revenue, COGS), and reports sum them.
- Period date ranges use `[start, end)` with the store's timezone.

---

## 7. Simulated Payments

Payments are simulated only. No real money moves. No payment gateway is used, and there is no real refund.

### 7.1 Methods and states

| Method | How the customer pays in the demo |
|---|---|
| `simulated_upi` | Customer clicks "Pay (simulated)" in the app. |
| `cash_on_delivery` | Cash is assumed to be collected at the door. The shopkeeper confirms it in the app. |
| `cash_on_pickup` | Cash is assumed to be collected at the counter. The shopkeeper confirms it in the app. |

Payment record status values:

| Status | Meaning |
|---|---|
| `simulated_paid` | A simulated online payment was confirmed by the system. No money was received. |
| `simulated_cash_collected` | The shopkeeper confirmed that cash is assumed to be collected. No money was recorded by the system. |
| `simulated_void` | The simulated payment record was voided because the order was cancelled or rejected. **This is not a real refund.** No money returns because no money was sent. |

`orders.payment_status` values: `unpaid`, `simulated_paid`, `simulated_void`.

The UI shows the word "simulated" at checkout, on receipts, and on the payment screen.

### 7.2 Simulated payment flow (separate from inventory and sales)

The payment service only writes `payments` rows and `orders.payment_status`. It never changes stock and never creates a sale.

1. **Online simulated payment (`simulated_upi`).** Customer calls `POST /api/v1/orders/{id}/pay`.
   - Allowed only while the order is `pending` (before acceptance) and `payment_status = 'unpaid'`.
   - Creates a `payments` row with status `simulated_paid` and a made-up reference such as `SIM-8F3K2`.
   - Sets `orders.payment_status = 'simulated_paid'`.
   - No stock change. No sale.
2. **Cash confirmation at handover (`cash_on_delivery`, `cash_on_pickup`).** At the door or at the counter, the shopkeeper calls `POST /api/v1/orders/{id}/confirm-cash`.
   - Allowed only when `payment_status = 'unpaid'` and the order is at the handover point: `ready` for `cash_on_pickup`, or `out_for_delivery` for `cash_on_delivery`.
   - Not allowed for `pending`, `accepted`, `preparing`, `cancelled`, `rejected`, `expired`, or `completed` orders. The shopkeeper moves the order to `ready` (pickup) or `out_for_delivery` (delivery) first.
   - Creates a `payments` row with status `simulated_cash_collected`.
   - Sets `orders.payment_status = 'simulated_paid'`.
   - No stock change. No sale. This step only records that the shopkeeper confirmed the simulated cash collection.
   - A repeated call when `payment_status` is already `simulated_paid` returns the existing payment and creates nothing new.
3. **Void on cancel or reject.** If a simulated payment exists and the order is cancelled or rejected, the payment row becomes `simulated_void` and `orders.payment_status = 'simulated_void'`. The order release function in Section 5.4 calls this void step in the same transaction. The payment service does not touch stock or the ledger.
4. **Completion check.** `complete_order` requires `payment_status = 'simulated_paid'` (Section 5.3, step 3). It does not create or change payment rows. If payment is still `unpaid`, completion is rejected with `PAYMENT_NOT_CONFIRMED`.

### 7.3 Cash payment sequence (summary)

The sequence is the same in Sections 5, 7, and 9:

1. Pickup: shopkeeper sets `ready`, confirms simulated cash with `confirm-cash`, then calls `complete`. Delivery: shopkeeper sets `out_for_delivery`, collects cash at the door, confirms simulated cash with `confirm-cash`, then calls `complete`.
2. `confirm-cash` sets `payment_status = 'simulated_paid'`. It does not change stock, create a sale, or complete the order.
3. `complete_order` checks `payment_status = 'simulated_paid'`. If it is not set, completion stops and asks the shopkeeper to confirm cash first. If it is set, completion commits stock, creates the sale, and sets status `completed` in one transaction.

---

## 8. AI and Speech Recognition

### 8.1 Purpose

The shopkeeper can speak or type a sentence such as "Bought 10 packets of Parle-G at 8 rupees each" or "Sold 2 litres of milk and 1 bread for cash". The system turns it into a structured draft that the shopkeeper confirms.

The customer interface does not use AI in the first version. Product search uses simple database filters.

### 8.2 Speech recognition flow

1. The shopkeeper records audio in the shopkeeper interface.
2. The browser sends the audio to FastAPI (`POST /api/v1/ai/transcribe`). Audio goes through the backend so the speech API key stays on the server.
3. FastAPI calls the multilingual speech-to-text API with the selected language (Hindi, Marathi, Telugu, Tamil, Kannada, English, or auto-detect).
4. FastAPI returns the transcript. The shopkeeper can edit it.

### 8.3 LLM flow (structured output)

1. FastAPI sends the transcript, the store's product names and IDs, and a strict JSON schema to the LLM API.
2. The LLM must return JSON that matches the schema. Each draft contains:
   - `intent`: `purchase`, `sale`, `expense`, or `note` (notes are covered in Section 8.5)
   - `items`: product ID or name, quantity (as a decimal number, so `0.5 kg` works), unit, and unit price only if the shopkeeper stated it
   - `note`, `language`, `confidence`
3. FastAPI validates the JSON against the schema and the product list.
   - Unknown products are flagged, not created.
   - Missing prices stay empty for the shopkeeper to fill.
   - Low-confidence results are marked for review.
   - The draft contains no totals. The backend calculates all totals on confirmation.
4. FastAPI stores the draft in `ai_drafts` with status `pending`.
5. The shopkeeper reviews the draft in the same form used for manual entry, edits it if needed, and confirms.
6. On confirmation, the frontend calls the normal purchase, sale, or expense endpoint. That endpoint runs all normal validations, stock checks, cost snapshots, and finance calculations. For `intent = 'note'`, confirmation calls `POST /api/v1/notes` instead (Section 8.5). The AI never writes to business tables directly.
7. The draft is marked `confirmed` or `rejected`. The created record stores `source = 'ai'` and `ai_draft_id` for audit.

### 8.4 Safety rules

- The LLM returns interpretations, not final numbers.
- The LLM never receives write access to the database.
- Every AI-created record is confirmed by a human before it exists.
- If the LLM API fails or returns invalid JSON, the shopkeeper records the transaction manually. The system never guesses.

### 8.5 AI agent and spoken notes

The AI agent lets the shopkeeper record anything by speaking, in any supported language, instead of typing it. It creates drafts for four intents: `purchase`, `sale`, `expense`, and `note`.

1. The shopkeeper speaks or types in the agent panel (Section 2.10). Speech goes to `POST /api/v1/ai/transcribe`. The transcript keeps the spoken language and any mixed-language content.
2. `POST /api/v1/ai/drafts` sends the transcript, the store's product list, the current UI language, and the JSON schema to the LLM. The LLM returns one JSON object:
   - `intent`: `purchase`, `sale`, `expense`, or `note`
   - for purchase, sale, or expense: `items`, `note`, `language`, `confidence` as in Section 8.3
   - for note: `title` (optional), `text` (the note in the spoken language), `language`, `confidence`
   - The draft contains no totals.
3. FastAPI validates the JSON. A note draft is accepted when `text` is not empty. FastAPI stores the draft in `ai_drafts` with `status = 'pending'`. A note draft has `intent = 'note'`.
4. On confirmation in the agent panel:
   - `purchase`, `sale`, `expense`: the normal form opens pre-filled. Saving calls the normal endpoint with all stock, cost, and finance checks.
   - `note`: the frontend calls `POST /api/v1/notes` with an `Idempotency-Key`. The backend saves a `notes` row with `store_id`, `created_by`, `title`, `text`, `language`, `source` (`voice` or `text`), and `ai_draft_id`, then marks the draft `confirmed`.
5. A note never changes stock, money, orders, or payments. It is the only record type the agent can create, and it is created only after the shopkeeper confirms.
6. Discard marks the draft `rejected`. A confirmed or rejected draft cannot change again.
7. Notes are listed in the AI Drafts page. The shopkeeper of the store can edit or delete a note. This changes no other record.

The safety rules in Section 8.4 apply to the agent too: the LLM interprets, the backend validates, and a human confirms.

---

## 9. Delivery and Pickup

Fulfillment is chosen by the customer at checkout and is fully store-managed. There is no live GPS tracking and no third-party delivery network.

### 9.1 Store pickup

1. Customer chooses pickup and submits the order. Status: `pending`.
2. Shopkeeper accepts: `accepted` → `preparing` → `ready`.
3. Customer sees the store address, store phone, and an order code such as `KP-1042`.
4. Payment at handover:
   - For `simulated_upi`, the payment was already confirmed while the order was `pending`, so `payment_status = 'simulated_paid'`.
   - For `cash_on_pickup`, the shopkeeper first taps "Confirm simulated cash collected" (`confirm-cash`). This sets `payment_status = 'simulated_paid'`. If payment is still unconfirmed, completion rejects with `PAYMENT_NOT_CONFIRMED`.
5. Only after payment is confirmed, the shopkeeper taps "Complete order". The single completion operation (Section 5.3) checks `payment_status = 'simulated_paid'`, commits stock, creates the sale, and sets status `completed`.

### 9.2 Home delivery

1. Customer chooses delivery, enters or selects an address, and submits the order. Status: `pending`.
2. Delivery fee comes from `stores.delivery_fee_paise` and is added by the backend. Delivery is allowed only when `stores.delivery_enabled` is true.
3. Shopkeeper accepts: `accepted` → `preparing` → `out_for_delivery`. The shopkeeper can add a staff name note for the demo. No map is shown.
4. Payment:
   - For `simulated_upi`, the payment was confirmed before acceptance, so `payment_status = 'simulated_paid'`.
   - For `cash_on_delivery`, the shopkeeper collects cash at the door and taps "Confirm simulated cash collected" (`confirm-cash`). This sets `payment_status = 'simulated_paid'`. If payment is still unconfirmed, completion rejects with `PAYMENT_NOT_CONFIRMED`.
5. After handover and payment confirmation, the shopkeeper taps "Complete order". The same completion operation (Section 5.3) checks `payment_status = 'simulated_paid'`, commits stock, creates the sale, and sets status `completed`.

### 9.3 Delivery and pickup rules

- Delivery address is required for delivery orders and is saved with the order.
- The customer can cancel only while the order is `pending`.
- The shopkeeper can reject a `pending` order, and can cancel an order in `accepted`, `preparing`, `ready`, or `out_for_delivery` (Section 5.1.1). A `completed` order cannot be cancelled.
- Rejection, cancellation (by customer or shopkeeper), or expiry releases reserved stock, moves each order item from `reserved` to `released`, and never changes physical stock.
- If a simulated payment existed, it is marked `simulated_void`. This is not a real refund.

---

## 10. Permissions Summary

| Action | Shopkeeper (own store) | Customer (own data) |
|---|---|---|
| Manage products, prices, and adjustments | Yes | No |
| Record purchases, counter sales, expenses | Yes | No |
| Create, edit, and confirm AI drafts | Yes | No |
| Save, edit, and delete spoken or typed notes | Yes | No |
| Edit store settings (delivery, low-stock threshold) | Yes | No |
| View reports and profit | Yes | No |
| View all orders of the store | Yes | No |
| Accept, reject, cancel, or complete orders | Yes | No |
| Confirm simulated cash collection | Yes | No |
| Browse active products and store details | Yes | Yes |
| Place an order and pay (simulated) | No | Yes |
| View own orders and status | No | Yes |
| Cancel own order while `pending` | No | Yes |

These rules are enforced in FastAPI on every endpoint. RLS policies repeat them for direct anon-key access only.

---

## 11. Proposed Folder Structure

```text
KhataProfit/
├── README.md
├── docs/
│   └── architecture.md
├── backend/
│   ├── pyproject.toml
│   ├── .env.example
│   ├── app/
│   │   ├── main.py                 # FastAPI app, CORS, routers, fallback expiry loop
│   │   ├── config.py               # Settings from environment
│   │   ├── dependencies.py         # JWT verification, role check, store/customer scope
│   │   ├── api/
│   │   │   └── v1/
│   │   │       ├── products.py
│   │   │       ├── purchases.py
│   │   │       ├── sales.py
│   │   │       ├── expenses.py
│   │   │       ├── orders.py       # place, accept, reject, cancel, complete, pay, confirm-cash
│   │   │       ├── reports.py      # dashboard summary, period reports
│   │   │       ├── notes.py        # create, edit, delete notes
│   │   │       └── ai.py           # transcribe, draft, confirm
│   │   ├── schemas/                # Pydantic models, Decimal quantities, integer paise
│   │   ├── services/
│   │   │   ├── auth.py             # JWKS verification, issuer/audience/expiry checks
│   │   │   ├── finance.py          # WAC, COGS, profit (pure functions on integer paise)
│   │   │   ├── inventory.py        # physical, reserved, available stock rules
│   │   │   ├── orders.py           # order calls to atomic SQL functions
│   │   │   ├── payments.py         # simulated payments only
│   │   │   ├── ai.py               # prompt, schema, validation
│   │   │   └── speech.py           # speech-to-text client
│   │   ├── db/
│   │   │   ├── supabase.py         # Server-side Supabase client (service-role key)
│   │   │   └── repositories/
│   │   └── core/
│   │       ├── errors.py
│   │       ├── idempotency.py
│   │       └── money.py            # paise helpers, round_half_up
│   ├── supabase/
│   │   ├── migrations/             # tables, constraints, RLS, RPC functions, pg_cron
│   │   └── seed.sql                # one demo store, products, users
│   └── tests/
└── frontend/                       # one React + Vite + TypeScript app
    ├── package.json
    ├── vite.config.ts
    ├── tailwind.config.js
    ├── .env.example                # only VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_BACKEND_URL
    └── src/
        ├── main.tsx
        ├── App.tsx                 # router with /shopkeeper/* and /customer/*
        ├── routes/
        │   ├── RequireRole.tsx     # role-based route guard (UX only)
        │   ├── shopkeeperRoutes.tsx
        │   └── customerRoutes.tsx
        ├── lib/
        │   ├── supabase.ts         # anon key, auth only
        │   └── api.ts              # shared API client: JWT, refresh, Idempotency-Key
        ├── types/                  # shared TypeScript types
        ├── i18n/                   # locale files (en, hi, mr, te, ta, kn), formatters
        ├── components/             # shared UI: layout, sidebar, bottom tabs, status chips
        ├── features/
        │   ├── auth/               # login, register, session
        │   ├── shopkeeper/
        │   │   ├── pages/          # Dashboard, Products, Purchases, Sales,
        │   │   │                   # Expenses, Orders, Reports, Drafts, Settings
        │   │   ├── dashboard/      # KPI cards, charts, dashboard widgets
        │   │   └── agent/          # voice input panel, transcript, AI draft review
        │   └── customer/
        │       └── pages/          # Store, ProductDetail, Cart, Checkout,
        │                           # Orders, OrderDetail
        └── styles/                 # Tailwind theme tokens (Section 2.8)
```

---

## 12. Summary of Invariants

1. One React application, one FastAPI backend, one PostgreSQL database, one store.
2. `available stock = physical stock − reserved stock` at all times.
3. Placing an order raises reserved stock only. Completing an order lowers physical stock and releases the same reserved stock. Reject, cancel (customer or shopkeeper), and expiry release reserved stock only.
4. Every stock change is atomic and has a `stock_ledger` row. Each order item moves `reserved → committed` or `reserved → released` exactly once, guarded by `order_items.reservation_status` and partial unique indexes on `stock_ledger`.
5. `complete_order()` commits stock and creates the sale exactly once, in one transaction. It runs only after `payment_status = 'simulated_paid'`. For cash, the shopkeeper runs `confirm-cash` at handover before `complete_order()`.
6. Reservation expiry runs on the server and touches only `pending` orders.
7. `net operating profit = (product revenue − COGS) + delivery income − operating expenses`, and each component is counted once.
8. Sale items store a cost snapshot, so past profit never changes when current cost changes.
9. Money is integer paise. Quantities support fractional values.
10. Payments are simulated. No real money moves, and no real refund exists.
11. The service-role key stays on the backend. FastAPI enforces authorization on every operation. RLS protects direct anon-key access only.
12. AI creates drafts. The shopkeeper confirms. The backend calculates.
13. Database constraints reject negative stock, zero or negative quantities, negative prices and costs, unknown statuses, and duplicate stock-ledger events per order item. Every financial and inventory write requires an `Idempotency-Key`.
14. The dashboard reads real data from the database. No number is hard-coded. Every widget, link, and button opens a real page or changes real data.
15. The layout works from phone width up to laptop width. Text is translatable, speech accepts supported languages, and the theme uses the warm general-store palette with no blue.
16. The AI agent creates drafts only. A note is the only record it can create, and only after the shopkeeper confirms it. A note never changes stock, money, orders, or payments.
