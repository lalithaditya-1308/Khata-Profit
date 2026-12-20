# KhataProfit

**An AI-powered business management and customer ordering platform for local stores.**

## About the Project

KhataProfit helps small retail shopkeepers manage their daily business operations through voice, chat, and manual input.

It combines inventory management, purchase and sales tracking, expense management, profit analytics, and customer ordering in one platform.

Customers can browse products, place orders, and choose home delivery or store pickup.

## Core Applications

### 1. Shopkeeper Dashboard

- Manage store information.
- Add, update, and remove products.
- Record purchases and sales.
- Track available inventory.
- Record operating expenses.
- Use multilingual voice-based transactions.
- Use AI to convert natural language into structured transactions.
- Review revenue, costs, and profit.
- Accept and manage customer orders.
- Manage delivery and pickup.

### 2. Customer Application

- Register and log in.
- Browse participating stores.
- Explore available products.
- Search for products.
- Add products to a shopping cart.
- Place orders.
- Choose home delivery or store pickup.
- Track order status.
- View order history.

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, Vite, TypeScript |
| Backend | Python, FastAPI |
| Database | Supabase PostgreSQL |
| Styling | Tailwind CSS |
| AI | LLM API with structured output |
| Speech Recognition | Multilingual speech API |
| Authentication | Supabase Auth |
| Version Control | Git and GitHub |

## Initial Development Scope

The first version will focus on one participating kirana store and a complete working demonstration.

The initial version will include:

- One shared inventory database.
- Shopkeeper and customer interfaces.
- Store-managed delivery.
- Home delivery and store pickup.
- Simulated payments.
- Voice-based transaction recording.

Advanced features such as live GPS tracking, third-party delivery networks, demand forecasting, and full accounting or tax software are outside the initial scope.

## Core Design Principles

1. Both applications must use the same backend and inventory database.
2. Every transaction must be validated before being saved.
3. AI interprets user input but must not independently calculate or modify financial records.
4. Financial calculations must be performed by deterministic backend logic.
5. Inventory must remain consistent across purchases, sales, and customer orders.
6. A completed sale must never be recorded twice.

## Project Goal

Build a reliable, integrated AI-powered retail management prototype for a hackathon within one month.