# QueueEase API

QueueEase API V2 is a multi-tenant digital queue management backend built with NestJS, designed to help organizations modernize their service delivery by replacing traditional physical queues with an efficient digital queuing system. Organizations can manage staff, services, and customer queues, while customers can conveniently join queues using their devices through the web or WhatsApp, view estimated waiting times, and plan their arrival to minimize unnecessary waiting.

QueueEase API bridges the gap between operational efficiency and customer convenience, making queue management smarter, faster, and more accessible.

## Features

- **Organizations and services:** Create and manage organizations, services, departments, opening schedules, queue prefixes, and daily capacity.
- **Users and roles:** Manage `MANAGER`, `ADMIN`, and `STAFF` users with role-based access control.
- **Authentication:** Email/password signup with verification, JWT access tokens, rotating refresh tokens with family-based reuse detection, email verification (with resend), password reset, and authenticated password change.
- **Ticketing:** Public ticket creation, today’s pending-ticket lookup with queue position and estimated wait, atomic compare-and-swap “serve next” ticket claiming so two staff never pick the same ticket, completion/no-show handling, and daily queue records.
- **Rate limiting:** Dual-window, Redis-backed throttling with per-route limits, independent IP and hashed email/phone buckets, `429`/`Retry-After` responses, and webhook exemptions.
- **Live queue tracking:** Per-service and organization-wide queue status, waiting counts, active queues, and recent completed tickets.
- **Queue analytics:** Daily totals for tickets disbursed, served, no-shows, and average wait times.
- **Transactional email:** Verification and password-reset emails sent through Brevo with BullMQ retries and exponential backoff.
- **WhatsApp bot:** Meta WhatsApp Cloud API webhook handling, signature verification, Redis-backed conversation sessions, BullMQ message processing, queue joining, today’s pending-ticket lookup, and `lastMessageId`-based idempotency.
- **API documentation:** Interactive Swagger/OpenAPI docs generated from the NestJS controllers and DTOs.
- **Testing:** Vitest unit tests plus PostgreSQL/Redis-backed integration and end-to-end tests with Supertest.

## Technologies Used

- **NestJS** — modular Node.js framework
- **TypeScript** — typed JavaScript
- **Express** — HTTP adapter
- **Prisma** — ORM and migrations
- **PostgreSQL** — primary database
- **Redis + BullMQ** — queues, retries, WhatsApp session storage, and distributed rate-limit counters
- **@nestjs/throttler** — global and per-route rate limiting
- **JWT** — access and refresh tokens
- **bcryptjs** — password hashing
- **class-validator / class-transformer** — request validation and transformation
- **Brevo API** — transactional email delivery
- **WhatsApp Cloud API** — customer messaging
- **Swagger / OpenAPI** — API documentation
- **Vitest + Supertest** — unit, integration, and end-to-end testing

## Project Structure

```text
src/
  common/        Shared decorators, enums, types, services, and utilities
  core/          Configuration, Prisma, BullMQ, filters, and Swagger setup
  modules/       Feature modules
  app.module.ts  Root application module
  bootstrap.ts   App configuration and startup
prisma/          Prisma schema and migrations
test/            Unit, integration, and e2e support
generated/       Generated Prisma client (created by Prisma)
```

## 🚀 Getting Started

### Prerequisites

- Node.js `20.19+` or `22.12+`
- npm
- A running PostgreSQL database
- A running Redis instance

### Installation

1. **Clone the repository and install dependencies**

   ```bash
   git clone https://github.com/JPraiseOfficial/queue-ease-v2.git
   cd queue-ease-apis-v2
   npm install
   ```

2. **Create the environment file**

   ```bash
   cp .env.example .env
   ```

   Fill in every required value in `.env`. The example file documents the database, server, JWT, Redis, email, WhatsApp, and application URL settings.

3. **Run database migrations**

   ```bash
   npx prisma migrate dev
   ```


4. **Start the development server**

   ```bash
   npm run start:dev
   ```

   The API runs on the port configured in `.env` (default `3000`).

5. **Build and run for production**

   ```bash
   npm ci
   npm run build
   npm run db:migrate
   npm run start:prod
   ```

   `prisma generate` runs automatically on install via the `postinstall` script, so `generated/prisma` is created on fresh clones and CI machines. `DATABASE_URL` must be available in the environment during install/build so Prisma can load its config (a syntactically valid placeholder is fine because generating the client does not connect to the database). Run `npm run db:migrate` once per release to apply pending migrations before starting the app.

### Required variables

The most important environment variables are listed below; see `.env.example` for the full set.

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | Yes | PostgreSQL connection string used by Prisma. |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | Yes / Yes / No | Redis connection for BullMQ queues and WhatsApp session storage. |
| `JWT_SECRET` | Yes | Signs access tokens, refresh tokens, email-verification tokens, and password-reset tokens. |
| `BREVO_API_KEY` | Yes | Sends verification and password-reset emails through Brevo. |
| `WHATSAPP_APP_SECRET` | Yes | Verifies `X-Hub-Signature-256` on incoming WhatsApp webhooks. |
| `WHATSAPP_VERIFY_TOKEN` | Yes | Validates the WhatsApp webhook verification challenge. |
| `WHATSAPP_TOKEN` | Yes | Authenticates outbound WhatsApp Cloud API messages. |
| `WHATSAPP_PHONE_NUMBER_ID` | Yes | Identifies the WhatsApp phone number used to send messages. |

## API Documentation

The API is documented with Swagger/OpenAPI. Swagger UI is available while the application is running outside the test environment.

**Swagger UI (live demo):**
**https://queue-ease-v2-production.up.railway.app/api-docs**

Local development: `http://localhost:3000/api-docs`

Swagger is disabled when `NODE_ENV=test`, so it does not affect test runs.

## API Overview

All application routes are served under `/api`.

- **Auth** — `/api/auth`
- **Organization** — `/api/org`
- **Services** — `/api/service`
- **Users** — `/api/user`
- **Tickets** — `/api/ticket`
- **Queue** — `/api/queue`
- **WhatsApp** — `/api/whatsapp`
- **Health check** — `/`

See the Swagger documentation for request bodies, role requirements, response schemas, and examples.

## 🧪 Testing

- **Unit tests** mock Prisma and external services.
- **Integration tests** use a real PostgreSQL database and Redis and cover exhaustive behavior: DTO validation, guards, the 409/401/403/404 response matrix, mass-assignment stripping, WhatsApp signature verification, `lastMessageId` idempotency, and the crash-retry dedupe window.
- **End-to-end tests** boot the full `AppModule` and exercise happy-path journeys through Supertest.

Integration and end-to-end tests need a `.env.test` file with test database and Redis credentials. The Vitest global setup syncs the test database schema before the suite starts.

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run start:dev` | Start the API in watch mode |
| `npm run build` | Build the production output |
| `npm run db:migrate` | Apply pending Prisma migrations to the database |
| `npm run start:prod` | Run the built application |
| `npm test` | Run unit tests |
| `npm run test:watch` | Run unit tests in watch mode |
| `npm run test:e2e` | Run end-to-end tests |
| `npm run test:cov` | Run tests with coverage |
| `npm run lint` | Run oxlint |
| `npm run format` | Format source and test files with Prettier |

## Contributing

Contributions are welcome. For significant changes, open an issue first.

1. Fork the project.
2. Create a feature branch.
3. Commit your changes.
4. Push the branch.
5. Open a pull request.

## 📄 License

This project is licensed under the [MIT License](LICENSE).
