<div align="center">

<img src="./logo.png" alt="Sakanak logo" width="160" />

# Sakanak

**Bed-level student housing for Egyptian universities, exposed as a REST API.**

Owners list apartments room by room and bed by bed. Students search, save and book a single bed.
Admins review every listing before it goes live, and an AI-assisted search helps students find the right place faster.

[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209-47A248?logo=mongodb&logoColor=white)](https://mongoosejs.com/)
[![Redis](https://img.shields.io/badge/Redis-node--redis%206-DC382D?logo=redis&logoColor=white)](https://redis.io/)
[![Zod](https://img.shields.io/badge/Validation-Zod%204-3E67B1)](https://zod.dev/)
![Version](https://img.shields.io/badge/version-1.0.0-blue)

[Overview](#overview) ·
[Features](#key-features) ·
[Architecture](#architecture) ·
[API Reference](#api-reference) ·
[Getting Started](#getting-started)

</div>

---

## Overview

Sakanak is the backend of a student-accommodation marketplace. Its data model is built around **beds**, not whole apartments: a property contains rooms, a room contains beds, and every bed is booked individually. That fits shared student housing, where several students rent places in the same flat.

The API serves three kinds of users:

| Role | What they do |
|---|---|
| **Student** | Explores and filters listings, saves favourites, requests a bed, tracks bookings, joins roommate groups, and asks the AI-assisted search for suggestions. |
| **Owner** | Builds listings (rooms, beds, photos), submits them for review, answers booking requests, confirms move-in and move-out, and watches occupancy. |
| **Admin** | Reviews submitted listings, verifies users, manages the FAQ knowledge base, and syncs the AI search index. |

**Main use cases**

- An owner drafts a listing, adds rooms and beds, uploads at least three photos, and submits it. An admin approves it and it becomes visible to students.
- A student filters active listings by university, area, price, amenities and capacity, then requests a bed for a move-in date and a duration of 3, 6, 9 or 12 months.
- The owner approves one request. The bed is held atomically, competing requests for the same bed are rejected automatically, and the student unlocks the owner's phone number and the exact address.
- After the owner confirms move-in, the bed is occupied until move-out, when it becomes available again.
- Students form roommate groups per university and area, and the group creator accepts or declines join requests.

**Backend responsibilities**

- Registration, email verification by OTP, JWT sessions with revocation, and role-based access control.
- Listing, booking and occupancy workflows, implemented as explicit state machines with atomic updates.
- Private image storage on S3-compatible object storage, with strict upload validation.
- In-app notifications written by the other modules.
- Integration with an external AI service that provides semantic search, while MongoDB stays the source of truth.

> **Scope.** This repository contains the backend only. It has no frontend, no OpenAPI/Swagger document, and no automated tests. See [Testing](#testing).

---

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [Technology Stack](#technology-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Database Design](#database-design)
- [API Reference](#api-reference)
- [Authentication and Authorization](#authentication-and-authorization)
- [Validation and Error Handling](#validation-and-error-handling)
- [External Services and Integrations](#external-services-and-integrations)
- [Environment Variables](#environment-variables)
- [Getting Started](#getting-started)
- [API Usage Examples](#api-usage-examples)
- [Security](#security)
- [Development Workflow](#development-workflow)
- [Testing](#testing)
- [Deployment](#deployment)
- [Performance and Scalability](#performance-and-scalability)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

---

## Key Features

Everything below is implemented in the codebase. Planned work is listed separately in the [Roadmap](#roadmap).

### Accounts and sessions

- **Registration for students and owners.** Email, an Egyptian mobile number (normalized to `+20…`), and a strong password. Admin accounts cannot self-register.
- **Email verification by OTP.** A six-digit code is stored hashed in Redis with a TTL, with limits on resends and on wrong attempts.
- **Login by email or phone number.** The phone number is looked up through a deterministic HMAC hash, so it can stay encrypted at rest.
- **JWT access and refresh tokens** with an issuer claim and a unique `jti`. Sessions can be revoked one at a time (Redis) or all at once (`changeCredentialTime`).
- **Password reset by OTP.** The response does not reveal whether an email is registered, and a reset logs out every existing session.
- **Role switching** between student and owner, and admin-controlled **user verification**.
- **Profile management** with profile image upload.

### Listings (owner)

- **Review workflow:** `draft → underReview → active` or `rejected`, with a reason shown to the owner.
- **Rooms and beds.** Beds are auto-labelled A, B, C… and capped at 10 rooms and 30 beds per property.
- **Photos.** Up to 10 per property, with a minimum of three required before submission.
- **Owner dashboard** with occupancy rate, pending requests and recent activity, plus a paginated "my listings" view with counters.
- **Safe deletion.** A property with live bookings cannot be deleted. One with booking history is archived instead of removed.

### Discovery (student)

- **Explore** with text search, areas, university, price range, bedrooms, capacity, type and amenities, sorted by recommendation, price or recency.
- **Recommended** (based on the student's university) and **recent** lists for a home screen.
- **Property details with privacy rules.** The exact address, the exact coordinates and the owner's phone are shown only after the owner approves the student. Everyone else gets coordinates rounded to about 100 m.
- **Favourites** with an idempotent save.

### Bookings and occupancy

- **Booking requests** with gender-policy checks, duplicate protection and a limit of five pending requests per student.
- **Approval is atomic.** The bed is held with a conditional update, competing pending requests for the same bed are rejected and notified, and the approved student gets the owner's contact details.
- **Occupancy management.** Move-in and move-out confirmations move the bed through `available → pending → occupied → available`.
- **CSV roster export** per property, protected against spreadsheet formula injection.

### In-app notifications

- In-app notifications created by the booking, property, community and user modules, with filters (`all`, `unread`, `booking`, `roommate`), an unread counter and mark-as-read.
- Creating a notification never fails the action that triggered it.

### Roommate community

- Students create roommate groups (2 to 8 members) per university and area, request to join, and the creator accepts or declines. Joins and accepts are single atomic updates, so a group can never exceed its capacity.

### AI-assisted search

- Students send a natural-language query with optional filters. The backend calls the external SAKANAK AI service for ranked document ids, then **re-checks everything against MongoDB** (status, availability, filters, privacy) before returning results.
- Admins manage a bilingual (Arabic and English) FAQ and can run a full index backfill.
- The AI index is kept in sync automatically, on a fire-and-forget basis. See [docs/AI_SYNC_CONTRACT.md](./docs/AI_SYNC_CONTRACT.md).

### Platform

- Layered architecture (controller, service, repository) with a generic repository base class.
- Zod request validation with strict schemas, a uniform response envelope, and centralized error handling.
- Rate limiting at three levels: global, authentication, and AI search.
- Strict TypeScript, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.

---

## Technology Stack

Versions are the ranges declared in `package.json`.

| Category | Technology | How it is used |
|---|---|---|
| **Language** | TypeScript `^5.9` | Compiled with `tsc` to CommonJS in `dist/` (`module: nodenext`, `strict: true`). |
| **Runtime** | Node.js **22 or newer** | `file-type@22` requires Node 22. The app also relies on the global `fetch`. |
| **Framework** | Express `^5.3` | Routing and middleware. |
| **Database** | MongoDB with Mongoose `^9.12` | Eight collections plus embedded documents, a `2dsphere` index, and partial unique indexes. |
| **Cache and state** | Redis (`redis ^6.3`) | OTP hashes, OTP counters, and the revoked-token list. |
| **Authentication** | `jsonwebtoken ^9.0`, `bcrypt ^6.0` | JWT sessions. bcrypt for passwords and for stored OTPs. |
| **Encryption** | `node:crypto` | AES-256-GCM for phone numbers, HMAC-SHA256 for the phone lookup hash. |
| **Validation** | Zod `^4.6` | Request body, params and query schemas, mostly `.strict()`. |
| **Rate limiting** | `express-rate-limit ^8.7` | Global, `/auth`, and per-student AI search limits. |
| **File uploads** | `multer ^2.5`, `file-type ^22.3` | In-memory uploads, with the real MIME type detected from the file's magic bytes. |
| **Object storage** | `@aws-sdk/client-s3` | S3-compatible client, configured for Cloudflare R2 through `R2_ENDPOINT`. |
| **Email** | Brevo transactional email API | Called with the global `fetch`. |
| **AI integration** | `axios ^1.22` | Server-to-server client for the SAKANAK AI service. |
| **Tooling** | `nodemon`, `concurrently`, `cross-env`, `dotenv` | Development loop and environment loading. |

There is no test framework, linter, formatter, logging library, container configuration or CI workflow in this repository.

---

## Architecture

Sakanak is a modular monolith with a classic layered structure. Each business area is a self-contained module under `src/modules`, and all modules share the same infrastructure in `src/common`, `src/middleware` and `src/DB`.

### System overview

```mermaid
flowchart LR
    Client([Client applications])

    subgraph API["Express 5 application"]
        MW["Global middleware<br/>json, cors, rate limit"]
        CT["Controllers<br/>routes and per-route middleware"]
        SV["Services<br/>business rules"]
        RP["Repositories<br/>generic MainRepo base class"]
        MD["Mongoose models"]
    end

    Client --> MW --> CT --> SV --> RP --> MD
    MD --> DB[("MongoDB")]
    SV --> RD[("Redis<br/>OTP and revoked tokens")]
    SV --> S3[("Cloudflare R2<br/>S3-compatible storage")]
    SV --> BR["Brevo<br/>email API"]
    SV --> AI["SAKANAK AI service<br/>semantic search"]
```

### Layers and responsibilities

| Layer | Location | Responsibility |
|---|---|---|
| **Entry point** | `src/index.ts` | Calls `bootstrap()`. Any startup failure is logged and exits the process with code 1. |
| **Bootstrap** | `src/app.bootstrap.ts` | Creates the Express app, registers global middleware and routers, connects MongoDB and Redis, and starts listening. |
| **Configuration** | `src/config/config.service.ts` | Loads `./src/config/.env.<NODE_ENV>` with `dotenv` and exports typed constants. |
| **Controllers** | `src/modules/*/*.controller.ts` | Declare routes and compose the middleware chain (authentication, authorization, validation, upload). Handlers call a service and are wrapped by `responseFormatter`. |
| **Validation** | `src/modules/*/*.validation.ts` | Zod schemas for `body`, `params` and `query`. |
| **Services** | `src/modules/*/*.service.ts` | Business rules, state transitions and orchestration. Each service is a class exported as a singleton. |
| **Repositories** | `src/DB/repositories` | `MainRepo<T>` wraps a Mongoose model (create, find, paginate, update, delete). One subclass per model. |
| **Models** | `src/DB/models` | Mongoose schemas, indexes and the user pre-save hook. |
| **Middleware** | `src/middleware` | `authentication`, `authorization`, `Validation`, `uploadMiddleware`, `responseFormatter`, `globalError`. |
| **Shared services** | `src/common/service` | Token service, R2 storage client, AI client, and the AI index sync service. |
| **Shared utilities** | `src/common/{security,utils,exception,interface}` | Hashing and encryption, enums, Egyptian phone handling, OTP helpers, email template, custom exceptions and interfaces. |

### Startup sequence

1. `app.set("trust proxy", 1)` so client IPs are correct behind one reverse proxy.
2. Global middleware: `express.json({ limit: "1mb" })`, `cors({ origin: "*" })`, and the global rate limiter.
3. `connectionDB()` connects to MongoDB. A failure is **logged but does not stop** the server.
4. `RedisInstance.connect()`. A failure **rejects `bootstrap()` and the process exits**.
5. Routes are registered: `GET /`, then `/auth` (behind an extra limiter), `/user`, `/property`, `/favorite`, `/booking`, `/occupancy`, `/notification`, `/assistant` and `/community`.
6. A catch-all handler returns `404 "the url is wrong"`, followed by `globalError`.
7. `app.listen(PORT)`.

### Request lifecycle

```mermaid
flowchart TD
    A[Incoming request] --> B["express.json (1 MB limit)"]
    B --> C[cors]
    C --> D["Global rate limiter<br/>300 requests per 10 min per IP"]
    D --> E{Path}
    E -->|"/auth"| F["Auth rate limiter<br/>40 requests per 10 min per IP"]
    E -->|other| G[Router]
    F --> G
    G --> H["authentication<br/>JWT, revocation, credential time"]
    H --> I["authorization<br/>role check"]
    I --> J["Validation<br/>Zod body, params, query"]
    J --> K["uploadMiddleware<br/>upload routes only"]
    K --> L["responseFormatter handler"]
    L --> M["Service, then repository, then MongoDB"]
    M --> N["JSON envelope"]
    H -.error.-> X[globalError]
    I -.error.-> X
    J -.error.-> X
    K -.error.-> X
    L -.error.-> X
```

Public routes (`/auth/*` and `GET /`) skip the authentication, authorization and upload steps. The order of validation and upload differs slightly between routes. For example, the property photo upload validates the path parameters before it reads the files.

### Cross-module collaboration

Modules call each other through their service singletons instead of reaching into each other's repositories.

| Caller | Calls | Purpose |
|---|---|---|
| booking, occupancy, property, user, community | `notificationService.notify()` | Create an in-app notification. Errors are swallowed and logged. |
| property, booking, occupancy, assistant | `aiSyncService` | Keep the AI index aligned with MongoDB, without awaiting the result. |
| favorite, assistant | `propertyService.formatCards()` | Reuse the listing card format. It batches bed and favourite lookups, so there is no N+1 query. |
| property | `userService.responseRate()` | Show the owner's response rate on a listing. |

---

## Project Structure

```text
sakanak/
├── docs/
│   └── AI_SYNC_CONTRACT.md          # what is indexed in the AI service, and when
├── src/
│   ├── index.ts                     # process entry point
│   ├── app.bootstrap.ts             # Express app, middleware, routers, listen
│   ├── config/
│   │   ├── config.service.ts        # loads ./src/config/.env.<NODE_ENV>
│   │   └── .env.example             # template for the environment file
│   ├── DB/
│   │   ├── connection.db.ts         # MongoDB connection
│   │   ├── redis.connection.ts      # Redis client wrapper (RedisInstance)
│   │   ├── models/                  # user, property, bed, booking, favorite,
│   │   │                            # notification, group, faq
│   │   └── repositories/            # MainRepo + one repository per model
│   ├── middleware/
│   │   ├── authentication.middleware.ts
│   │   ├── authorization.middleware.ts
│   │   ├── validation.middleware.ts
│   │   ├── multer.middleware.ts
│   │   ├── response.middleware.ts
│   │   └── error.middleware.ts
│   ├── modules/                     # each folder: controller, service, validation, index
│   │   ├── auth/
│   │   ├── user/
│   │   ├── property/                # listings, rooms, beds, photos, admin review
│   │   ├── favorite/
│   │   ├── booking/
│   │   ├── occupancy/               # move-in, move-out, CSV roster
│   │   ├── notification/
│   │   ├── assistant/               # AI search, FAQ management, index sync
│   │   └── community/               # roommate groups
│   ├── common/
│   │   ├── exception/               # AppException and HTTP-specific subclasses
│   │   ├── interface/               # TypeScript interfaces for models and helpers
│   │   ├── security/                # bcrypt, HMAC hash, AES-256-GCM
│   │   ├── service/                 # token, s3 (R2), ai, ai-sync
│   │   └── utils/
│   │       ├── enum/                # all enums (roles, statuses, universities, ...)
│   │       ├── email/               # OTP helpers, HTML template, Brevo sender
│   │       ├── multer/              # upload and file-type validation
│   │       ├── generalRules.ts      # shared Zod rules (email, password, phone, id, page)
│   │       ├── phone.ts             # Egyptian phone validation and normalization
│   │       ├── regex.ts             # regex escaping for search
│   │       └── sort.ts
│   └── types/express.d.ts           # req.user and req.payload typings
├── package.json
├── package-lock.json
├── tsconfig.json
└── sakanak_logo.png
```

`dist/` is generated by `npm run build` and is git-ignored.

---

## Database Design

Sakanak uses **MongoDB through Mongoose**. There are eight collections. Rooms are embedded inside their property, and the emergency contact is embedded inside the user. All schemas enable `timestamps` (except where noted), `strict: true` and `strictQuery: true`.

### Entity relationships

```mermaid
erDiagram
    USER ||--o{ PROPERTY : "owns"
    PROPERTY ||--o{ BED : "has"
    USER ||--o{ BOOKING : "requests as student"
    USER ||--o{ BOOKING : "receives as owner"
    PROPERTY ||--o{ BOOKING : "is booked through"
    BED ||--o{ BOOKING : "is requested in"
    USER ||--o{ FAVORITE : "saves"
    PROPERTY ||--o{ FAVORITE : "is saved in"
    USER ||--o{ NOTIFICATION : "receives"
    USER ||--o{ GROUP : "creates"
    GROUP }o--o{ USER : "members and join requests"

    USER {
        ObjectId _id PK
        string fullName
        string email UK
        string password "bcrypt hash"
        string role "student, owner, admin"
        string phone "AES-256-GCM"
        string phoneHash UK "HMAC-SHA256, sparse"
        string university
        Date confirmEmail
        Date changeCredentialTime
        Date verifiedAt
    }
    PROPERTY {
        ObjectId _id PK
        ObjectId owner FK
        string folderId
        string title
        string type "apartment, sharedRoom"
        number price
        string status "draft, underReview, active, rejected, archived"
        object location "GeoJSON Point"
        object_array rooms "embedded"
        number bedsTotal
    }
    BED {
        ObjectId _id PK
        ObjectId propertyId FK
        ObjectId roomId "embedded room id"
        string label
        number price
        string status "available, pending, occupied"
        ObjectId tenantId FK
        ObjectId bookingId FK
    }
    BOOKING {
        ObjectId _id PK
        string code UK
        ObjectId studentId FK
        ObjectId ownerId FK
        ObjectId propertyId FK
        ObjectId bedId FK
        Date moveInDate
        number durationMonths
        string status
    }
    FAVORITE {
        ObjectId _id PK
        ObjectId userId FK
        ObjectId propertyId FK
    }
    NOTIFICATION {
        ObjectId _id PK
        ObjectId userId FK
        string type
        string title
        boolean isRead
    }
    GROUP {
        ObjectId _id PK
        ObjectId creatorId FK
        string name
        string university
        number maxMembers
        ObjectId_array members
        ObjectId_array requests
    }
    FAQ {
        ObjectId _id PK
        string question
        string answer
        string language
        boolean isActive
    }
```

`FAQ` has no relationships. `BED.roomId` points to the `_id` of a room embedded in `PROPERTY.rooms`, so it is not a reference to a separate collection. Fields are abbreviated in the diagram. Full tables follow.

### Constraints: database level versus application level

| Level | What enforces it |
|---|---|
| **MongoDB (indexes)** | Unique indexes (`user.email`, `user.phoneHash`, `booking.code`, `favorite {userId, propertyId}`, the partial unique booking index) and the `2dsphere` geo index. |
| **Application (Mongoose)** | `required`, `enum`, `min`, `max`, `minLength`, `maxLength`, `trim`, `lowercase`, and defaults. They run when documents are saved through Mongoose, not inside MongoDB itself. |
| **Application (Zod)** | Request validation before any service code runs. It is generally stricter than the schema, for example a price must be an integer between 100 and 200000. |

### Users (`users`)

| Field | Type | Notes |
|---|---|---|
| `fullName` | String | Required, trimmed, 3 to 80 characters. |
| `email` | String | Required, **unique**, lowercase, trimmed. |
| `password` | String | Required. Hashed with bcrypt in the pre-save hook. |
| `role` | Enum | `student` (default), `owner`, `admin`. |
| `phone` | String | Stored **encrypted** (AES-256-GCM, `iv:tag:ciphertext` in hex). |
| `phoneHash` | String | HMAC-SHA256 of the phone number. **Unique, sparse.** Used for login and duplicate detection. |
| `gender` | Enum | `male`, `female`. |
| `language` | Enum | `en` (default), `ar`. |
| `confirmEmail` | Date | Set when the OTP is confirmed. Its absence means the email is unconfirmed. |
| `changeCredentialTime` | Date | Tokens issued before this moment are rejected. |
| `image` | String | Object-storage key of the profile image. |
| `university`, `faculty`, `studentId` | Enum, String, String | Academic details. Faculty is up to 80 characters and student id up to 40. |
| `emergencyContact` | Embedded | `{ name, relation, phone }`, all required, no `_id`. |
| `verifiedAt` | Date | Set by an admin. Cleared when the university or student id changes. |

`toJSON` removes `password`, `phoneHash` and `__v`. A pre-save hook hashes the password when it is modified, and when `phone` is modified it computes `phoneHash` and then encrypts the number.

### Properties (`properties`)

| Field | Type | Notes |
|---|---|---|
| `owner` | ObjectId → User | Required, indexed. |
| `folderId` | String | Required. A UUID that names the property's folder in object storage. |
| `title` | String | Required, 5 to 100 characters. |
| `description` | String | Up to 2000 characters. |
| `type` | Enum | `apartment`, `sharedRoom`. |
| `price` | Number | Required, `>= 0`. |
| `university`, `area`, `city` | Enum, String, String | Location descriptors used for filtering. |
| `distanceMinutes` | Number | `>= 0`. |
| `address` | String | Up to 200 characters. Hidden until a booking is approved. |
| `location` | GeoJSON `Point` | `[lng, lat]`. Exact value is hidden until approval. |
| `genderPolicy` | Enum | `male`, `female`, `any` (default). |
| `bathrooms` | Number | Default 1. |
| `amenities` | Enum[] | `wifi`, `ac`, `washingMachine`, `desk`, `kitchen`, `heater`. |
| `houseRules` | Enum[] | `noSmoking`, `quietHours`, `universityId`, `noPets`. |
| `quietHoursFrom` | String | `HH:mm`. |
| `photos` | String[] | Object-storage keys. |
| `rooms` | Embedded[] | `{ _id, name (<= 40), label (<= 40) }`. |
| `bedrooms`, `bedsTotal` | Number | Counters kept in sync by the service. |
| `status` | Enum | `draft` (default), `underReview`, `active`, `rejected`, `archived`. |
| `rejectReason`, `verifiedAt` | String, Date | Set by the admin review. |

**Indexes:** `{ owner }`, `{ status, university, area, price }`, and `{ location: "2dsphere" }` (sparse).

### Beds (`beds`)

| Field | Type | Notes |
|---|---|---|
| `propertyId` | ObjectId → Property | Required. |
| `roomId` | ObjectId | Required. Refers to an embedded room. |
| `label` | String | Required, up to 10 characters. Auto-generated as A, B, C… |
| `price` | Number | Required, `>= 0`. Monthly price of this bed. |
| `status` | Enum | `available` (default), `pending` (held by an approved booking), `occupied`. |
| `tenantId`, `bookingId` | ObjectId | Set while the bed is held or occupied. |

**Index:** `{ propertyId, status }`.

### Bookings (`bookings`)

| Field | Type | Notes |
|---|---|---|
| `code` | String | Required, **unique**. Format `SK-` plus six digits. |
| `studentId`, `ownerId`, `propertyId`, `bedId` | ObjectId | All required references. |
| `moveInDate` | Date | Required. |
| `durationMonths` | Number | Required. The API accepts 3, 6, 9 or 12. |
| `pricePerMonth` | Number | Required. A snapshot of the bed price at request time. |
| `status` | Enum | `pending` (default), `approved`, `rejected`, `cancelled`, `movedIn`, `movedOut`. |
| `rejectReason`, `approvedAt`, `movedInAt`, `movedOutAt` | String, Date | Lifecycle data. |

**Indexes:** `{ studentId, status, createdAt: -1 }`, `{ ownerId, status, createdAt: -1 }`, `{ bedId, status }`, and a **partial unique index** on `{ studentId, bedId }` that applies only while the status is `pending`, `approved` or `movedIn`. That index lets a student request the same bed again after a rejection or cancellation, but never hold two live requests for it.

### Favorites, notifications, groups and FAQs

| Collection | Fields | Indexes and notes |
|---|---|---|
| **`favorites`** | `userId`, `propertyId` (both required). Only `createdAt` is stored. | Unique `{ userId, propertyId }`. |
| **`notifications`** | `userId`, `type` (`booking`, `roommate`, `message`, `property`, `system`), `title`, `body`, `data` (free-form object), `isRead` (default `false`). Only `createdAt` is stored. | `{ userId, createdAt: -1 }` and `{ userId, isRead }`. |
| **`groups`** | `name` (4 to 80), `university`, `area` (2 to 60), `description` (<= 500), `rentPerPerson` (`>= 0`), `maxMembers` (2 to 8), `creatorId`, `members[]`, `requests[]`. | `{ createdAt: -1 }`, `{ university, createdAt: -1 }`, `{ creatorId }`. |
| **`faqs`** | `question` (5 to 300), `answer` (5 to 2000), `language` (`en`, `ar`; default `ar`), `isActive` (default `true`). | `{ isActive, createdAt: -1 }`. |

The notification type `message` is defined but no module currently creates it.

### State machines

**Property lifecycle**

```mermaid
stateDiagram-v2
    [*] --> draft: owner creates
    draft --> underReview: owner submits
    rejected --> underReview: owner re-submits
    underReview --> active: admin approves
    underReview --> rejected: admin rejects with reason
    active --> archived: owner deletes and booking history exists
```

Deleting a listing that has live bookings is refused. A listing with no booking history is **deleted permanently**, together with its beds and stored photos. In practice only an `active` listing can have booking history, so only an active listing can end up `archived`. A listing under review cannot be edited, while an **active** listing can be edited in place without a new review.

**Booking lifecycle**

```mermaid
stateDiagram-v2
    direction LR
    [*] --> pending: student requests
    pending --> approved: owner approves
    pending --> rejected: owner rejects or bed allocated elsewhere
    pending --> cancelled: student cancels
    approved --> cancelled: student cancels
    approved --> movedIn: owner confirms move-in
    movedIn --> movedOut: owner confirms move-out
```

**Bed lifecycle**

```mermaid
stateDiagram-v2
    direction LR
    [*] --> available
    available --> pending: booking approved, bed held
    pending --> available: approved booking cancelled
    pending --> occupied: move-in confirmed
    occupied --> available: move-out confirmed
```

---

## API Reference

The API exposes **65 endpoints** across nine modules, plus a public welcome route (`GET /`) that returns `{ "message": "welcome to <PROJECT_NAME> server" }`. There is no Swagger/OpenAPI document in the repository, so this section is the reference.

### Conventions

| Topic | Behaviour |
|---|---|
| **Base URL** | `http://localhost:7000` by default (`PORT`). No version prefix. |
| **Content type** | JSON bodies, except uploads (`multipart/form-data`, field name `attachment`). |
| **Authentication** | `Authorization: Bearer <access_token>`. `/auth/*` is public. `POST /user/rotate-token` expects the **refresh** token. |
| **Authorization** | Role checked per route: `student`, `owner` or `admin`. A wrong role returns `403 "forbidden account"`. |
| **Identifiers** | 24-character hexadecimal MongoDB ObjectIds. |
| **Strict bodies** | Most body and query schemas reject unknown fields with a `400 Validation Error`. |
| **Pagination** | Query `page` (`>= 1`) and `limit` (`1` to `50`). Default `limit` is 10, or 20 for notifications. |
| **Sorting and search** | Fixed per endpoint. `explore` accepts `sort` and `search`. Groups accept `search`. |

**Success envelope**

```json
{
  "message": true,
  "status": 200,
  "data": {},
  "extra": "optional human-readable note"
}
```

`data` and `extra` are omitted when empty. Paginated endpoints return `data: { dataInfo, data: [...] }` where `dataInfo` is `{ count, totalPages, page, limit }`. Notification lists add `unreadCount`, and some lists add `counts` or `summary`.

**Common errors.** Every endpoint can return `400` (validation), `401` (missing, invalid, expired or revoked token), `403` (wrong role) and `429` (rate limit). See [Error response format](#error-response-format).

### Authentication

Public routes, with an extra limit of **40 requests per 10 minutes per IP**.

| Method | Path | Description |
|---|---|---|
| `POST` | `/auth/signup` | Register a student or owner and send a confirmation OTP. |
| `PATCH` | `/auth/confirm_otp` | Confirm the email address with the OTP. |
| `POST` | `/auth/resend_otp` | Send a new confirmation OTP. |
| `POST` | `/auth/login` | Log in with email or phone and password. |
| `POST` | `/auth/forget_password_send_otp` | Send a password-reset OTP. |
| `PATCH` | `/auth/update_password` | Set a new password using the OTP. |

<details>
<summary><strong>Request and response details</strong></summary>

**`POST /auth/signup`**
- Body: `role` (`student` or `owner`), `fullName` (3 to 80 characters), `email`, `phone` (Egyptian mobile, for example `01012345678`, normalized to `+201012345678`), `password` (8 to 128 characters with an uppercase letter, a lowercase letter, a digit and a special character).
- `201` with `data` set to `{ _id, fullName, email, role, image }` and `extra: "user signup successfully, check your email for the OTP"`.
- Errors: `409` if the email or the phone already exists. `500` if the OTP email cannot be sent, in which case the new user is deleted so signup can be retried.

**`PATCH /auth/confirm_otp`**
- Body: `{ "email": "...", "otp": "123456" }`.
- Errors: `400` if the account does not exist, is already confirmed, or the OTP is wrong or expired. `429` after too many wrong attempts, in which case a new OTP must be requested.

**`POST /auth/resend_otp`**
- Body: `{ "email": "..." }`.
- Errors: `400` if the account does not exist or is already confirmed. `409` while the previous OTP is still valid (the message includes the remaining seconds). `429` after too many requests in the trail window.

**`POST /auth/login`**
- Body: `{ "identifier": "<email or phone>", "password": "..." }`. An identifier containing `@` is treated as an email, anything else as a phone number.
- `200` with `data: { access_token, refresh_token, user: { _id, fullName, email, role, image } }`.
- Errors: `401` for invalid credentials (one message for every cause). `403` if the email is not confirmed.

**`POST /auth/forget_password_send_otp`**
- Body: `{ "email": "..." }`. The response is the same whether or not the email is registered.

**`PATCH /auth/update_password`**
- Body: `{ "email": "...", "otp": "123456", "newPassword": "..." }`. The new password follows the same rules as signup.
- Errors: `400` for a wrong or expired OTP, `429` after too many wrong attempts. On success every existing session is invalidated.

</details>

### Users and profile

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/user/profile` | Any role | Current profile with role-specific statistics. |
| `PATCH` | `/user/profile` | Any role | Update profile fields. |
| `PATCH` | `/user/switch-role` | Student, Owner | Switch between student and owner mode. |
| `POST` | `/user/rotate-token` | Refresh token | Issue a new token pair. |
| `POST` | `/user/logout` | Any valid token | Log out of this session or of all sessions. |
| `PATCH` | `/user/profile-image` | Any role | Upload a profile image. |
| `GET` | `/user/image/*path` | Any valid token | Stream a property photo or a profile image. |
| `PATCH` | `/user/verify/:userId` | Admin | Mark a user as verified or not verified. |

<details>
<summary><strong>Request and response details</strong></summary>

**`GET /user/profile`**
- Returns `_id, fullName, email, phone (decrypted), role, gender, language, image, university, faculty, studentId, emergencyContact, isVerified, createdAt` and `stats`.
- `stats` for owners: `{ properties, responseRate, hostingYears }`. For everyone else: `{ bookings, saved }`. `responseRate` is the percentage of non-cancelled requests the owner has already answered, or `null` when there are none.

**`PATCH /user/profile`**
- Body (all optional, at least one required, unknown fields rejected): `fullName`, `phone`, `gender` (`male` or `female`), `language` (`en` or `ar`), `university`, `faculty` (2 to 80), `studentId` (3 to 40), `emergencyContact` (`{ name, relation, phone }`).
- Changing `university` or `studentId` clears the verified status.
- Errors: `409` if the phone number is used by another account.

**`PATCH /user/switch-role`**
- Body: `{ "role": "student" | "owner" }`. Errors: `403` for admins, `409` if already in that mode.

**`POST /user/rotate-token`**
- Send the **refresh** token as the bearer token. A new pair is returned and the old session id is revoked.
- Error: `409` if the current access token is still valid for more than five minutes.

**`POST /user/logout`**
- Body: `{ "actions": 1 }` logs out this session (default). `{ "actions": 0 }` logs out every session.

**`PATCH /user/profile-image`**
- `multipart/form-data` with one image in the `attachment` field. Maximum 5 MB, JPEG, PNG, GIF or WebP. Returns the new storage key. The previous image is deleted.

**`GET /user/image/*path`**
- Streams the object whose storage key is given in the path, with `Cache-Control: private, max-age=3600`. Only property photos (`sakanak/Property/...`) and profile images (`sakanak/User/<id>/profile/...`) can be requested, and anything else is a `404`.

**`PATCH /user/verify/:userId`**
- Body: `{ "verified": true }`. Verifying sends the user a `system` notification. Returns `{ _id, isVerified }`.

</details>

### Properties

Fixed paths such as `/explore` are declared before `/:propertyId`, so they are never mistaken for an id.

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/property/explore` | Student | Search and filter active listings. |
| `GET` | `/property/recommended` | Student | Active listings near the student's university. |
| `GET` | `/property/recent` | Student | Newest active listings. |
| `GET` | `/property/mine` | Owner | The owner's listings with counters and a summary. |
| `GET` | `/property/dashboard` | Owner | Occupancy, pending requests and recent activity. |
| `GET` | `/property/review-queue` | Admin | Listings waiting for review. |
| `POST` | `/property` | Owner | Create a draft listing. |
| `GET` | `/property/:propertyId` | Any role | Listing details. |
| `PATCH` | `/property/:propertyId` | Owner | Update listing fields. |
| `DELETE` | `/property/:propertyId` | Owner | Delete or archive a listing. |
| `PATCH` | `/property/:propertyId/submit` | Owner | Submit a draft or rejected listing for review. |
| `PATCH` | `/property/:propertyId/review` | Admin | Approve or reject a listing. |
| `DELETE` | `/property/admin/:propertyId` | Admin | Delete a listing for good with its rooms, beds, photos and favourites. Optional body `{ reason }`. Live bookings are cancelled and their students notified. Returns `{ _id, roomsDeleted, bedsDeleted, bookingsCancelled }`. |
| `POST` | `/property/:propertyId/rooms` | Owner | Add a room with its beds. |
| `DELETE` | `/property/:propertyId/rooms/:roomId` | Owner | Delete a room and its beds. |
| `POST` | `/property/:propertyId/rooms/:roomId/beds` | Owner | Add a bed to a room. |
| `PATCH` | `/property/:propertyId/beds/:bedId` | Owner | Change the price of an available bed. |
| `DELETE` | `/property/:propertyId/beds/:bedId` | Owner | Delete an available bed. |
| `POST` | `/property/:propertyId/photos` | Owner | Upload up to 10 photos. |
| `DELETE` | `/property/:propertyId/photos` | Owner | Delete photos by storage key. |

<details>
<summary><strong>Request and response details</strong></summary>

**`GET /property/explore`**
- Query (all optional, unknown fields rejected): `search`, `areas` (comma-separated), `university`, `minPrice`, `maxPrice`, `bedrooms` (minimum), `capacity` (minimum total beds), `type` (`apartment` or `sharedRoom`), `amenities` (comma-separated, all must match), `sort` (`recommended`, `priceAsc`, `priceDesc`, `newest`; default `recommended`), `page`, `limit`.
- `minPrice` must not exceed `maxPrice`. `search` matches title, area, city and university display names.
- Returns `{ dataInfo, data: [card] }`. A card contains `_id, title, type, price, status, university, area, city, distanceMinutes, bedrooms, bedsTotal, bedsAvailable, amenities, cover, isVerified, isNew, isFavorite, approxLocation`. A listing is `isNew` for seven days.

**`GET /property/recommended`** and **`GET /property/recent`**
- Query: `limit` (default 6). Return an array of cards. `recommended` falls back to the latest listings when nothing matches the student's university.

**`GET /property/mine`**
- Query: `status` (`draft`, `underReview`, `active`, `rejected`), `page`, `limit`. Archived listings are never shown.
- Returns `{ summary, counts, dataInfo, data }`. `summary` has `totalListings, bedsTotal, bedsAvailable, estMonthlyRevenue` (the sum of occupied bed prices).

**`GET /property/dashboard`**
- Returns `properties`, `beds`, `pendingRequests`, `occupancyRate`, `occupancyTarget` (a constant 85) and the five most recent activity entries (booking changes and verifications).

**`GET /property/review-queue`**
- Query: `page`, `limit`. Oldest submissions first, with the owner's name, email, image and verified date.

**`POST /property`**
- Body (strict): `{ "title": "...", "type": "sharedRoom", "price": 1500 }`. `title` is 5 to 100 characters, `price` is an integer from 100 to 200000.
- `201` with the new draft document.

**`GET /property/:propertyId`**
- Visible to everyone while `active`. Non-active listings are visible only to their owner and to admins, and archived listings return `404`.
- The exact `address` and `location` are returned only to the owner, to admins, and to a student whose booking is `approved` or `movedIn`. Others receive `address: null` and rounded coordinates. `owner.phone` is returned only to a student with an approved or moved-in booking.

**`PATCH /property/:propertyId`**
- Body (all optional, at least one required): `title`, `type`, `price`, `description`, `university`, `area`, `city`, `distanceMinutes` (0 to 120), `address`, `location` (`{ lat, lng }`), `genderPolicy`, `bathrooms` (0 to 10), `amenities`, `houseRules`, `quietHoursFrom` (`HH:mm`).
- Errors: `404` if not owned or not found, `409` while the listing is under review.

**`DELETE /property/:propertyId`**
- Errors: `409` if there are pending, approved or moved-in bookings. With booking history the listing is archived, otherwise it is deleted together with its beds and photos. Favourites are removed in both cases.

**`PATCH /property/:propertyId/submit`**
- Requires `university, area, city, address, location`, at least one room with one bed, and at least three photos. A missing requirement returns `400` with the missing items. Only `draft` and `rejected` listings can be submitted.

**`PATCH /property/:propertyId/review`**
- Body: `{ "decision": "approve" | "reject", "reason": "..." }`. `reason` (5 to 500 characters) is required when rejecting.
- Approval sets `verifiedAt`, indexes the listing in the AI service, and notifies the owner. Rejection stores the reason and notifies the owner.
- Error: `404` if the listing is not under review.

**`POST /property/:propertyId/rooms`**
- Body: `{ "name": "Room 1", "label": "optional", "beds": [{ "price": 1500, "label": "optional" }] }` with 1 to 6 beds. Returns `{ room, beds }`.
- Limits: 10 rooms and 30 beds per property. Bed labels default to the first free letters A, B, C…

**`DELETE /property/:propertyId/rooms/:roomId`**
- Errors: `409` if any bed in the room is reserved or occupied, or if an active property would be left without beds.

**`POST /property/:propertyId/rooms/:roomId/beds`**, **`PATCH .../beds/:bedId`**, **`DELETE .../beds/:bedId`**
- Create body: `{ "price": 1500, "label": "optional" }`. Update body: `{ "price": 1600 }`. Only available beds can be updated or deleted (`409` otherwise).

**`POST /property/:propertyId/photos`**
- `multipart/form-data`, field `attachment`, up to 10 files per request and 10 per property, 5 MB each, JPEG, PNG, GIF or WebP. Returns the full photo key list.

**`DELETE /property/:propertyId/photos`**
- Body: `{ "keys": ["sakanak/Property/..."] }` (1 to 10). An active property cannot drop below three photos.

</details>

### Favorites

All routes are for students.

| Method | Path | Description |
|---|---|---|
| `GET` | `/favorite` | Paginated saved listings (only listings that are still active). |
| `POST` | `/favorite/:propertyId` | Save an active listing. Saving twice keeps one record. |
| `DELETE` | `/favorite/:propertyId` | Remove a saved listing. |

`POST` and `DELETE` return `{ propertyId, isFavorite }`. `POST` returns `404` for a listing that is not active.

### Bookings

| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/booking` | Student | Request a bed. |
| `POST` | `/booking/whole-property` | Student | Request every bed of a property in one booking. Body `{ propertyId, moveInDate, durationMonths }`. Allowed only when no bed is held or occupied. `GET /property/:propertyId` returns `wholeProperty: { canBook, bedsCount, pricePerMonth }` to show the button. |
| `GET` | `/booking/mine` | Student | The student's bookings. |
| `GET` | `/booking/requests` | Owner | Booking requests received. |
| `PATCH` | `/booking/:bookingId/approve` | Owner | Approve a pending request and hold the bed. |
| `PATCH` | `/booking/:bookingId/reject` | Owner | Reject a pending request. |
| `PATCH` | `/booking/:bookingId/cancel` | Student | Cancel a pending or approved request. |

<details>
<summary><strong>Request and response details</strong></summary>

**`POST /booking`**
- Body (strict): `{ "bedId": "<id>", "moveInDate": "2027-02-01", "durationMonths": 9 }`. `moveInDate` cannot be in the past or more than a year ahead. `durationMonths` is one of `3`, `6`, `9`, `12`.
- `201` with the booking (code `SK-xxxxxx`, `pricePerMonth` copied from the bed). The owner is notified.
- Errors: `404` for an unknown bed or inactive property. `409` if the bed is not available, the student already has a live request on it, or five requests are already pending. `400` if the property has a gender policy and the profile has no gender. `403` if the gender does not match the policy.

**`GET /booking/mine`**
- Query: `status` (`pending`, `approved`, `rejected`, `cancelled`), `page`, `limit`. The `approved` tab groups `approved`, `movedIn` and `movedOut`.
- Returns `{ counts, dataInfo, data }`. The owner's phone is included only for `approved` and `movedIn` bookings.

**`GET /booking/requests`**
- Query: `status` (`pending`, `approved`, `rejected`), `page`, `limit`. Cancelled requests are never shown to owners.

**`PATCH /booking/:bookingId/approve`**
- The bed is held with a conditional update, so only one request can win it. Other pending requests on the same bed are rejected with the reason "The bed was allocated to another request" and their students are notified.
- Errors: `404` if the request is not found or not pending. `409` if the bed is no longer available.

**`PATCH /booking/:bookingId/reject`**
- Body: `{ "reason": "optional, 3 to 300 characters" }`. The student is notified.

**`PATCH /booking/:bookingId/cancel`**
- Cancelling an approved booking releases the held bed. The owner is notified. Returns `{ _id, status }`.

</details>

### Occupancy

All routes are for owners and apply to properties the owner owns.

| Method | Path | Description |
|---|---|---|
| `GET` | `/occupancy/property/:propertyId` | Rooms and beds with status, tenant, booking, and an occupancy summary. |
| `GET` | `/occupancy/property/:propertyId/export` | Download the roster as CSV. |
| `PATCH` | `/occupancy/beds/:bedId/move-in` | Confirm move-in: bed `pending` to `occupied`, booking to `movedIn`. |
| `PATCH` | `/occupancy/beds/:bedId/move-out` | Confirm move-out: bed back to `available`, booking to `movedOut`. |

The CSV is served as `text/csv; charset=utf-8` with a UTF-8 byte-order mark, as `roster-<propertyId>.csv`. It includes the tenant's decrypted phone number. Cells that start with `=`, `+`, `-` or `@` are prefixed so spreadsheets do not run them as formulas. `409` is returned when a bed has no approved booking waiting for move-in, or is not occupied. The student is notified of both transitions.

### Notifications

Available to every authenticated role. Notifications are created by the system, and there is no endpoint to create one.

| Method | Path | Description |
|---|---|---|
| `GET` | `/notification` | Paginated list, newest first. Query: `filter` (`all`, `unread`, `booking`, `roommate`), `page`, `limit`. Returns `{ dataInfo, unreadCount, data }`. |
| `GET` | `/notification/unread-count` | Returns `{ unreadCount }`. |
| `PATCH` | `/notification/read-all` | Marks everything as read and returns `{ updated }`. |
| `PATCH` | `/notification/:notificationId/read` | Marks one as read. `404` if it does not belong to the user. |

### Assistant

| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/assistant/search` | Student | AI-assisted search. Limited to 15 requests per minute per student. |
| `POST` | `/assistant/sync` | Admin | Upload all active listings, available beds and active FAQs to the AI index. |
| `GET` | `/assistant/health` | Admin | Check whether the AI service is reachable. |
| `GET` | `/assistant/faqs` | Admin | Paginated FAQ list. |
| `POST` | `/assistant/faqs` | Admin | Create a FAQ. |
| `PATCH` | `/assistant/faqs/:faqId` | Admin | Update a FAQ. |
| `DELETE` | `/assistant/faqs/:faqId` | Admin | Delete a FAQ. |

<details>
<summary><strong>Request and response details</strong></summary>

**`POST /assistant/search`**
- Body (strict): `query` (2 to 300 characters), and optional `type` (`apartment`, `bed`, `faq`), `university`, `maxPrice` (100 to 200000), `genderPolicy`, `availableOnly`, `limit` (1 to 10, default 5).
- Returns `{ query, language, message, total, results }`. `language` is `ar` when the query contains Arabic characters, otherwise `en`, and it selects the language of `message`. Each result is one of:
  - `{ "type": "apartment", "property": <card> }`
  - `{ "type": "bed", "bed": { _id, label, price, roomName }, "property": <card> }`
  - `{ "type": "faq", "faq": { _id, question, answer } }`
- Errors: `500` if the AI service rejects its credentials, `400` if it rejects the request, `503` if it is unreachable. The raw AI error is never forwarded.

**`POST /assistant/sync`**
- Returns `{ apartments, beds, faqs, total, uploaded, failed }`. Documents are uploaded one by one and retried once. `failed` lists the document type, id and HTTP status of each failure. The operation only upserts, it never removes documents from the AI index.

**`GET /assistant/health`**
- Returns `{ "ai": "healthy" }` or `{ "ai": "unreachable" }`.

**`POST /assistant/faqs`** and **`PATCH /assistant/faqs/:faqId`**
- Create body (strict): `question` (5 to 300), `answer` (5 to 2000), `language` (`en` or `ar`, default `ar`), `isActive` (default `true`). The update body takes the same fields, all optional, with at least one required.
- Creating, updating and deleting a FAQ also updates the AI index in the background.

</details>

### Community

All routes are for students. Roommate groups are visible to every student, but only the creator sees the pending join requests.

| Method | Path | Description |
|---|---|---|
| `GET` | `/community` | Paginated groups. Query: `search`, `university`, `page`, `limit`. |
| `POST` | `/community` | Create a group. A student can create at most three. |
| `GET` | `/community/:groupId` | Group details with members and the caller's `membership`. |
| `POST` | `/community/:groupId/join` | Ask to join. The creator is notified. |
| `PATCH` | `/community/:groupId/requests/:userId/accept` | Creator accepts a request. The student is notified. |
| `PATCH` | `/community/:groupId/requests/:userId/decline` | Creator declines a request. The student is notified. |
| `DELETE` | `/community/:groupId/membership` | Leave the group or withdraw a pending request. |
| `DELETE` | `/community/:groupId` | Creator deletes the group. |

Create body (strict): `{ "name": "...", "university": "du_coll", "area": "...", "description": "optional", "rentPerPerson": 1200, "maxMembers": 4 }` with `name` 4 to 80 characters, `rentPerPerson` an integer from 300 to 100000, and `maxMembers` from 2 to 8. The creator becomes the first member. Every group in a response includes `membership`, one of `creator`, `member`, `requested`, `full` or `none`. A group accepts at most 30 pending requests. The creator cannot leave their own group and must delete it instead.

<details>
<summary><strong>Supported <code>university</code> values</strong></summary>

`du_nuba`, `du_coll`, `du_nati`, `cairo_univ`, `ain_shams`, `alex_univ`, `mansoura_univ`, `tanta_univ`, `zagazig_univ`, `assiut_univ`, `menoufia_univ`, `benha_univ`, `helwan_univ`, `suez_canal`, `minia_univ`, `fayoum_univ`, `beni_suef`, `sohag_univ`, `aswan_univ`, `port_said`, `suez_univ`, `damietta_univ`, `kafr_el_sheikh`, `sadat_city`, `matrouh_univ`, `new_valley`, `luxor_univ`, `south_valley`, `arish_univ`, `other`

</details>

---

## Authentication and Authorization

### Registration and email verification

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant A as API
    participant R as Redis
    participant M as MongoDB
    participant B as Brevo

    C->>A: POST /auth/signup
    A->>M: create user (password hashed, phone encrypted)
    A->>R: store bcrypt hash of a 6-digit OTP with a TTL
    A->>B: send the OTP email
    A-->>C: 201 user summary
    C->>A: PATCH /auth/confirm_otp
    A->>R: compare OTP and count wrong attempts
    A->>M: set confirmEmail
    A-->>C: 200
    C->>A: POST /auth/login
    A->>M: find by email or phone hash, compare password
    A-->>C: access token and refresh token
```

### Tokens and sessions

| Aspect | Implementation |
|---|---|
| **Format** | JWT signed with `jsonwebtoken` (default HS256). Payload claims: `sub` (user id), `jti` (random UUID), `iss` (`ISSUER`), `iat`, `exp`. |
| **Two secrets** | `ACCESS_TOKEN_SIGNATURE` and `REFRESH_TOKEN_SIGNATURE`. The refresh token is only accepted by `POST /user/rotate-token`. |
| **Lifetimes** | `ACCESS_TOKEN_EXPIRES_IN` and `REFRESH_TOKEN_EXPIRES_IN`, in seconds. The example file uses 3600 (one hour) and 31536000 (one year). |
| **Shared `jti`** | The access and refresh tokens of one login share the same `jti`, so revoking a session revokes both. |
| **Single logout** | `POST /user/logout` writes `User::<userId>::Revoke_Token::<jti>` to Redis, with a TTL that lasts until the refresh token would have expired. |
| **Logout everywhere** | `{ "actions": 0 }` sets `changeCredentialTime` on the user. Any token issued before that instant is rejected. A password reset does the same. |
| **Rotation** | `POST /user/rotate-token` is allowed only when the current access token is expired or expires within five minutes. It issues a new pair and revokes the old `jti`. |

### What the `authentication` middleware checks

1. A `Bearer` credential is present.
2. The signature, expiry and issuer are valid, and the payload contains `sub`, `jti` and `iat`.
3. The user still exists.
4. The `jti` is not in the Redis revocation list.
5. `changeCredentialTime` is not later than the token's `iat`.

On success it attaches `req.user` and `req.payload`. Any failure is a `401`.

### Passwords, OTPs and enumeration

- Passwords are hashed with **bcrypt** (`SALT` rounds, default 10) in the user pre-save hook. Password reset assigns the plain password and lets the hook hash it once.
- OTPs are six digits from `crypto.randomInt`, stored as a **bcrypt hash** in Redis with a TTL (`OTP_TTL`).
- A new OTP cannot be requested while the previous one is active. Requests are counted per action within `OTP_TRAILS_TTL` and capped at `OTP_MAX_TRAILS`.
- Wrong guesses are counted and capped at `OTP_MAX_ATTEMPTS`. When the cap is reached the OTP is deleted.
- Login returns one error message for an unknown account and for a wrong password. The password-reset request answers the same way for registered and unknown emails.

### Role-based authorization

The `authorization([...roles])` middleware compares `req.user.role` with the allowed roles for the route.

| Capability | Student | Owner | Admin |
|---|:-:|:-:|:-:|
| Own profile, logout, token rotation | ✓ | ✓ | ✓ |
| Switch between student and owner | ✓ | ✓ | |
| Explore, favourites, booking requests, roommate groups, AI search | ✓ | | |
| Manage listings, answer requests, confirm move-in and move-out, export roster | | ✓ | |
| Review listings, verify users, manage FAQs, sync the AI index | | | ✓ |
| View a listing's details | ✓ | ✓ | ✓ |
| Notifications | ✓ | ✓ | ✓ |

Ownership is enforced inside the queries, not only by role. For example, services filter by `owner: user._id` or `studentId: user._id`, so an owner cannot touch another owner's property. There is no admin seeding: signup only creates students and owners (see [Getting Started](#getting-started)).

---

## Validation and Error Handling

### Request validation

- Every route that accepts input declares a **Zod** schema for `body`, `params` and/or `query`. Shared rules (email, password, Egyptian phone, ObjectId, OTP, page, limit) live in `common/utils/generalRules.ts`.
- The `Validation` middleware parses each part. On success it **replaces `req.body`, `req.params` and `req.query` with the parsed values**, so transformed values (normalized phone, lowercased email, numeric page) reach the service. Express 5 makes `req.query` and `req.params` read-only, so the middleware redefines them.
- Most schemas are `.strict()`, so unknown fields produce an error instead of being ignored.
- File uploads are validated separately: size limit, then the real MIME type from the file's magic bytes, against an image allow-list.

### Error classes

`AppException(message, status, cause?)` is the base class. The HTTP-specific subclasses are `BadRequestException` (400), `UnauthorizedException` (401), `ForbiddenException` (403), `NotFoundException` (404), `ConflictException` (409), `TooManyRequestsException` (429), `InternalServerErrorException` (500) and `ServiceUnavailableException` (503).

### Error response format

Every error handled by `globalError` has this shape:

```json
{
  "message": false,
  "status": 400,
  "err_message": "Validation Error",
  "cause": [
    {
      "code": "too_small",
      "path": ["password"],
      "message": "Password must be at least 8 characters long."
    }
  ],
  "stack": "present outside production only"
}
```

| Field | Meaning |
|---|---|
| `message` | Always `false` for errors. |
| `status` | HTTP status code. |
| `err_message` | Human-readable message. |
| `cause` | Extra detail. For validation errors it is the list of Zod issues (each with `code`, `path`, `message` and more). |
| `stack` | Included only when `NODE_ENV` is not `production`. |

`globalError` also normalizes some library errors:

| Source | Result |
|---|---|
| Mongoose `CastError` (malformed id) | `400 "Invalid id"` |
| MongoDB duplicate key (`11000`) | `409 "Duplicate value"` |
| `MulterError` | `400` |
| Any `5xx` | Logged on the server. In production the message becomes `"Internal server error"` and `cause` is hidden. |
| Unknown route | `404 "the url is wrong"` |

Rate-limit responses use the same keys: `{ "message": false, "status": 429, "err_message": "too many requests" }`. Search throttling uses `"too many searches, wait a minute and try again"`.

**Status codes in use**

| Code | When |
|---|---|
| `200` / `201` | Success / resource created. |
| `400` | Validation failed, invalid id, invalid file, or a business rule such as an incomplete listing. |
| `401` | Missing, malformed, expired, revoked or wrong-type token, or invalid login. |
| `403` | Wrong role, unconfirmed email at login, or a policy violation such as the gender policy. |
| `404` | Resource not found, not owned by the caller, or hidden from the caller. |
| `409` | State conflict: duplicate, unavailable bed, active OTP, listing under review. |
| `429` | Rate limit or OTP limits. |
| `500` / `503` | Unexpected failure / AI service unavailable. |

**Handling errors on the client.** Branch on `status` first. Show `err_message` for `4xx` responses. For `400` validation errors, map `cause[].path` to form fields. On `401`, try `POST /user/rotate-token` with the refresh token once, then send the user to login. Treat `429` as retryable after a delay and `5xx` as retryable with backoff.

---

## External Services and Integrations

| Service | Purpose | Where it is used |
|---|---|---|
| **MongoDB** | Primary datastore. | `src/DB/connection.db.ts`, models and repositories. |
| **Redis** | OTP hashes and counters, revoked-token list. | `src/DB/redis.connection.ts`, `auth.service`, `token.service`, `authentication.middleware`. |
| **Cloudflare R2 (S3 API)** | Private storage for profile images and property photos. | `src/common/service/s3.service.ts`. |
| **Brevo** | Transactional email (OTP messages). | `src/common/utils/email/sendEmail.ts`. |
| **SAKANAK AI service** | Semantic search over listings, beds and FAQs. | `src/common/service/ai.service.ts`, `ai-sync.service.ts`, `assistant.service.ts`. |

### Redis

Redis is a hard dependency at startup. Key patterns:

| Key | Content | TTL |
|---|---|---|
| `User::<email>::<action>::OTP` | bcrypt hash of the OTP. `action` is `ConfirmEmail` or `ForgotPassword`. | `OTP_TTL` |
| `User::<email>::<action>::trails::OTP` | Counter of OTPs requested. | `OTP_TRAILS_TTL` |
| `User::<email>::<action>::attempts::OTP` | Counter of wrong guesses. | `OTP_TTL` |
| `User::<userId>::Revoke_Token::<jti>` | Revoked session marker. | Until the refresh token expires. |

### Object storage (R2)

The AWS S3 client is created with `AWS_REGION`, `R2_ENDPOINT` and static credentials. Objects are uploaded with a **private ACL** under the key `sakanak/<path>/<uuid>__<sanitized-filename>`:

- Profile images: `sakanak/User/<userId>/profile/...`
- Property photos: `sakanak/Property/<folderId>/...`

The database stores keys, not URLs. Clients fetch images through `GET /user/image/*path`, and the API streams them from storage. Multi-file uploads are sequential, and if one fails the files already uploaded are deleted. Deleting a property with no booking history removes its whole folder.

### Brevo

`sendEmail` posts to `https://api.brevo.com/v3/smtp/email` with the `api-key` header. The sender is `APP_EMAIL` (it must be a verified sender in Brevo) with `PROJECT_NAME` as the display name. The OTP email uses an HTML template. If sending fails during signup, the user record is rolled back. If it fails during an OTP request, the stored OTP is deleted and a `500` is returned.

### SAKANAK AI service

The backend is the only client of the AI service, and the API key never reaches end users. Calls carry the `X-API-Key` header.

| Call | Purpose | Timeout |
|---|---|---|
| `POST /search` | Ranked document ids for a query, with optional filters. | 20 s |
| `PUT /index/{document_type}/{document_id}` | Upsert one document (`apartment`, `bed` or `faq`). | 60 s |
| `DELETE /index/{document_type}/{document_id}` | Remove one document. | 20 s |
| `POST /index/rebuild` | Bulk upsert. | 120 s |
| `GET /health` | Used by `GET /assistant/health`. | 20 s |

Design rules, as implemented:

- **MongoDB is the source of truth.** The AI service only returns ids and their order. The backend reloads those documents and re-applies status, availability, the student's filters and the privacy rules.
- **Only active data is indexed.** Active properties, available beds of active properties, and active FAQs. Addresses, phone numbers and coordinates are never put in the indexed text.
- **Sync is fire-and-forget.** It runs after property edits, room and bed changes, admin approval, property deletion or archiving, booking approval and cancellation, move-out, and FAQ changes. A failed sync is logged and never fails the user's request.
- **Errors are translated.** AI `401`/`503` becomes a generic `500`, `422` becomes `400`, and anything else becomes `503`. Raw AI errors are not forwarded.

The details are in [docs/AI_SYNC_CONTRACT.md](./docs/AI_SYNC_CONTRACT.md).

---

## Environment Variables

Configuration is read from `./src/config/.env.<NODE_ENV>` (relative to the **current working directory**, so start the app from the repository root). `NODE_ENV` defaults to `development`. A template is provided in `src/config/.env.example`. Never commit your real `.env.*` files. They are already git-ignored.

| Variable | Description | Required | Example |
|---|---|---|---|
| `NODE_ENV` | Selects the env file. `production` hides stack traces and masks `5xx` messages. Set it in the shell, not in the file. | No (default `development`) | `production` |
| `PORT` | HTTP port. | No (default `7000`) | `7000` |
| `PROJECT_NAME` | Shown in the welcome route and used as the email sender name. | Recommended | `SAKANAK` |
| `DB_URI_PROD` | MongoDB connection string. **The app reads this variable in every environment.** | Yes | `mongodb://127.0.0.1:27017/sakanak` |
| `REDIS_URI` | Redis connection URL. | Yes | `redis://127.0.0.1:6379` |
| `SALT` | bcrypt cost factor. | No (default `10`) | `10` |
| `ENCRYPTION_KEY` | Secret used for AES-256-GCM and for the phone HMAC. **Must be exactly 32 bytes.** | Yes | `0123456789abcdef0123456789abcdef` |
| `ISSUER` | JWT `iss` claim. Used when signing and verifying. | Yes | `sakanak` |
| `ACCESS_TOKEN_SIGNATURE` | Secret for access tokens. | Yes | `<long random string>` |
| `ACCESS_TOKEN_EXPIRES_IN` | Access token lifetime in seconds. | Yes | `3600` |
| `REFRESH_TOKEN_SIGNATURE` | Secret for refresh tokens. Use a different value from the access secret. | Yes | `<long random string>` |
| `REFRESH_TOKEN_EXPIRES_IN` | Refresh token lifetime in seconds. | Yes | `31536000` |
| `OTP_TTL` | OTP validity in seconds. | Yes | `300` |
| `OTP_TRAILS_TTL` | Window in seconds for counting OTP requests. | Yes | `1800` |
| `OTP_MAX_TRAILS` | Maximum OTP requests within that window. | Yes | `3` |
| `OTP_MAX_ATTEMPTS` | Maximum wrong OTP guesses. | Yes | `5` |
| `APP_EMAIL` | Sender address for emails (verified in Brevo). | Yes for email | `no-reply@example.com` |
| `BREVO_API_KEY` | Brevo API key. | Yes for email | `<brevo api key>` |
| `AWS_REGION` | Region for the S3 client. Use `auto` for R2. | Yes | `auto` |
| `AWS_BUCKET_NAME` | Storage bucket name. | Yes | `sakanak-media` |
| `AWS_ACCESS_KEY` | Storage access key id. | Yes | `<access key id>` |
| `AWS_SECRET_ACCESS_KEY` | Storage secret key. | Yes | `<secret access key>` |
| `R2_ENDPOINT` | S3-compatible endpoint of the bucket. | Yes | `https://<account-id>.r2.cloudflarestorage.com` |
| `SAKANAK_AI_URL` | Base URL of the AI service. | Yes for the assistant | `https://ai.example.com` |
| `SAKANAK_API_KEY` | API key sent as `X-API-Key`. | Yes for the assistant | `<ai service key>` |
| `ALLOWED_ORIGINS` | Comma-separated frontend origins. Parsed by the config, but **not currently applied**: CORS allows all origins. | No | `http://localhost:3000` |

**Notes**

- `ENCRYPTION_KEY` must be 32 bytes, otherwise Node throws `Invalid key length` the first time a phone number is encrypted. The placeholder in `.env.example` is 33 characters long and fails. The in-code fallback is invalid too. Generate a valid key with `node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"`.
- Missing numeric settings (the token lifetimes and the four `OTP_*` values) become `NaN`, which breaks token creation and OTP limits, so treat them as required.
- `config.service.ts` also exports `DB_URI`, `APP_PASSWORD`, `WEB_CLIENT_ID` and `IVLENGTH`. The application does not read them. `.env.example` contains `IVLENGTH`, but the encryption code uses a fixed 12-byte IV.
- `AWS_ACCESS_KEY` and `AWS_SECRET_ACCESS_KEY` are the names this project uses, even though the storage is R2.

---

## Getting Started

### Prerequisites

| Requirement | Notes |
|---|---|
| **Node.js 22 or newer** and npm | `file-type@22` requires Node 22. |
| **MongoDB** | A local instance or a hosted cluster. |
| **Redis** | Required at startup. The server exits if it cannot connect. |
| **Brevo account** | Needed to send OTP emails. Without a working `BREVO_API_KEY` signup fails, because there is no development mail fallback. |
| **S3-compatible bucket** (R2) | Needed for profile images and property photos only. |
| **SAKANAK AI service** | Needed for `/assistant/*` only. The rest of the API works without it. |

If you only need MongoDB and Redis locally, you can start them with Docker. These commands are a convenience and are not part of the repository:

```bash
docker run -d --name sakanak-mongo -p 27017:27017 mongo:7
docker run -d --name sakanak-redis -p 6379:6379 redis:7
```

### Installation

```bash
# 1. Clone the repository
git clone <your-repository-url> sakanak
cd sakanak

# 2. Install dependencies
npm install

# 3. Create the environment file. The file name must match NODE_ENV
cp src/config/.env.example src/config/.env.development
```

Edit `src/config/.env.development` and fill in the values described in [Environment Variables](#environment-variables). In particular, replace the placeholder `ENCRYPTION_KEY` with a valid 32-byte value.

### Run in development

```bash
npm run build        # first compile, so dist/ exists
npm run start:conc   # tsc --watch + nodemon with NODE_ENV=development
```

The server listens on `http://localhost:7000` unless `PORT` is set. Check it:

```bash
curl http://localhost:7000/
# {"message":"welcome to SAKANAK server"}
```

### Run in production mode

```bash
npm run build
NODE_ENV=production npm start        # reads src/config/.env.production
```

On Windows, use `npx cross-env NODE_ENV=production node dist/index.js`. Run the command from the repository root, because the env file path is resolved from the current directory.

### Create the first admin

Signup only creates students and owners, and the repository has no seeding script. One way to get an admin is to register and confirm a normal account, then change its role directly in MongoDB:

```javascript
db.users.updateOne({ email: "admin@example.com" }, { $set: { role: "admin" } })
```

Log in again afterwards. An admin can then review listings, verify users and manage FAQs. After the first listings are approved, run `POST /assistant/sync` once to load the AI index.

---

## API Usage Examples

The examples use `curl` and the default base URL. Replace placeholders such as `<OWNER_TOKEN>` with real values. Request bodies match the validation schemas.

```bash
BASE_URL=http://localhost:7000
```

### 1. Register, confirm and log in

```bash
curl -X POST $BASE_URL/auth/signup -H "Content-Type: application/json" -d '{
  "role": "owner",
  "fullName": "Mona Hassan",
  "email": "mona.owner@example.com",
  "phone": "01012345678",
  "password": "Str0ng!Pass"
}'

# the six-digit code arrives by email
curl -X PATCH $BASE_URL/auth/confirm_otp -H "Content-Type: application/json" -d '{
  "email": "mona.owner@example.com",
  "otp": "123456"
}'

curl -X POST $BASE_URL/auth/login -H "Content-Type: application/json" -d '{
  "identifier": "mona.owner@example.com",
  "password": "Str0ng!Pass"
}'
```

The login response contains `data.access_token` and `data.refresh_token`.

### 2. Owner: build and submit a listing

```bash
# create a draft
curl -X POST $BASE_URL/property \
  -H "Authorization: Bearer <OWNER_TOKEN>" -H "Content-Type: application/json" \
  -d '{ "title": "Sunny shared apartment", "type": "sharedRoom", "price": 1500 }'

# fill in the details (use the _id returned above)
curl -X PATCH $BASE_URL/property/<PROPERTY_ID> \
  -H "Authorization: Bearer <OWNER_TOKEN>" -H "Content-Type: application/json" \
  -d '{
    "university": "du_coll",
    "area": "El-Gomhoria",
    "city": "Damanhour",
    "address": "12 Example Street",
    "location": { "lat": 31.0341, "lng": 30.4682 },
    "genderPolicy": "female",
    "amenities": ["wifi", "ac"]
  }'

# add a room with two beds
curl -X POST $BASE_URL/property/<PROPERTY_ID>/rooms \
  -H "Authorization: Bearer <OWNER_TOKEN>" -H "Content-Type: application/json" \
  -d '{ "name": "Room 1", "beds": [ { "price": 1500 }, { "price": 1500 } ] }'

# upload at least three photos
curl -X POST $BASE_URL/property/<PROPERTY_ID>/photos \
  -H "Authorization: Bearer <OWNER_TOKEN>" \
  -F "attachment=@photo1.jpg" -F "attachment=@photo2.jpg" -F "attachment=@photo3.jpg"

# submit for review
curl -X PATCH $BASE_URL/property/<PROPERTY_ID>/submit -H "Authorization: Bearer <OWNER_TOKEN>"
```

### 3. Admin: approve the listing

```bash
curl -X PATCH $BASE_URL/property/<PROPERTY_ID>/review \
  -H "Authorization: Bearer <ADMIN_TOKEN>" -H "Content-Type: application/json" \
  -d '{ "decision": "approve" }'
```

### 4. Student: discover, save and book

```bash
# filtered, paginated search
curl "$BASE_URL/property/explore?university=du_coll&maxPrice=2000&amenities=wifi,ac&sort=priceAsc&page=1&limit=5" \
  -H "Authorization: Bearer <STUDENT_TOKEN>"

# save a listing
curl -X POST $BASE_URL/favorite/<PROPERTY_ID> -H "Authorization: Bearer <STUDENT_TOKEN>"

# request a bed (move-in date must be today or later, and within a year)
curl -X POST $BASE_URL/booking \
  -H "Authorization: Bearer <STUDENT_TOKEN>" -H "Content-Type: application/json" \
  -d '{ "bedId": "<BED_ID>", "moveInDate": "2027-02-01", "durationMonths": 9 }'
```

### 5. Owner: approve and confirm move-in

```bash
curl -X PATCH $BASE_URL/booking/<BOOKING_ID>/approve -H "Authorization: Bearer <OWNER_TOKEN>"
curl -X PATCH $BASE_URL/occupancy/beds/<BED_ID>/move-in -H "Authorization: Bearer <OWNER_TOKEN>"
curl -L -o roster.csv $BASE_URL/occupancy/property/<PROPERTY_ID>/export -H "Authorization: Bearer <OWNER_TOKEN>"
```

### 6. Notifications, AI search and cleanup

```bash
# unread notifications
curl "$BASE_URL/notification?filter=unread" -H "Authorization: Bearer <STUDENT_TOKEN>"

# AI-assisted search
curl -X POST $BASE_URL/assistant/search \
  -H "Authorization: Bearer <STUDENT_TOKEN>" -H "Content-Type: application/json" \
  -d '{ "query": "female only room near the university under 2000", "genderPolicy": "female", "maxPrice": 2000, "limit": 5 }'

# remove a saved listing, and log out of this session
curl -X DELETE $BASE_URL/favorite/<PROPERTY_ID> -H "Authorization: Bearer <STUDENT_TOKEN>"
curl -X POST $BASE_URL/user/logout -H "Authorization: Bearer <STUDENT_TOKEN>" -H "Content-Type: application/json" -d '{ "actions": 1 }'
```

**Example success response** (`GET /property/explore`, one result, abbreviated):

```json
{
  "message": true,
  "status": 200,
  "data": {
    "dataInfo": { "count": 1, "totalPages": 1, "page": 1, "limit": 5 },
    "data": [
      {
        "_id": "665f0c2e9a1b2c3d4e5f6a7b",
        "title": "Sunny shared apartment",
        "type": "sharedRoom",
        "price": 1500,
        "status": "active",
        "university": "du_coll",
        "area": "El-Gomhoria",
        "city": "Damanhour",
        "bedrooms": 1,
        "bedsTotal": 2,
        "bedsAvailable": 2,
        "amenities": ["wifi", "ac"],
        "cover": "sakanak/Property/<folderId>/<uuid>__photo1.jpg",
        "isVerified": true,
        "isNew": true,
        "isFavorite": false,
        "approxLocation": { "lat": 31.034, "lng": 30.468 }
      }
    ]
  }
}
```

---

## Security

### Implemented protections

| Area | Mechanism |
|---|---|
| **Passwords** | bcrypt with a configurable cost (`SALT`). The password hash is stripped from every serialized user. |
| **Sensitive data at rest** | Phone numbers are encrypted with AES-256-GCM (random 12-byte IV, authentication tag). A separate HMAC-SHA256 hash allows lookups and uniqueness checks without decrypting. |
| **Sessions** | Short-lived signed JWTs with issuer and `jti`. Per-session revocation in Redis. Global invalidation through `changeCredentialTime`. Rotation is restricted to near-expiry tokens. |
| **OTP protection** | Hashed storage, TTL, request throttling, a wrong-attempt cap, and deletion after success. |
| **Account enumeration** | Generic login failure message. Generic response for password-reset requests. |
| **Input validation** | Zod on body, params and query, with strict schemas. Search input is regex-escaped before it reaches MongoDB. The JSON body is limited to 1 MB. |
| **Rate limiting** | 300 requests per 10 minutes per IP globally, 40 per 10 minutes per IP on `/auth`, and 15 per minute per student on AI search. |
| **File uploads** | In-memory only. 5 MB limit, image allow-list (JPEG, PNG, GIF, WebP) checked against the file's magic bytes, private objects, sanitized file names with random prefixes. |
| **Authorization** | Role checks plus ownership filters inside queries. Conflicting writes use conditional atomic updates. |
| **Privacy by design** | Exact address, exact coordinates and the owner's phone are hidden until a booking is approved. Public coordinates are rounded. None of this reaches the AI index. |
| **CSV export** | Formula-injection guard on every cell. |
| **Error output** | In production, `5xx` messages are generic and stack traces and `cause` are hidden. |
| **AI integration** | API key kept server-side, raw AI errors never forwarded, and AI results re-validated against MongoDB. |

### Known limitations

This list is intentionally honest. None of these are hidden from the code, and none are claimed to be solved.

- **CORS is open.** The app uses `cors({ origin: "*" })`. `ALLOWED_ORIGINS` is parsed but never applied.
- **No security headers.** There is no `helmet` or equivalent.
- **One key, two purposes.** `ENCRYPTION_KEY` is used both for AES encryption and for the phone HMAC, so it cannot be rotated without re-processing every phone number.
- **Emergency contact phone is not encrypted.** Only `user.phone` goes through the encryption hook.
- **Image access is key-based.** `GET /user/image/*path` allows any authenticated user to stream any property photo or profile image whose storage key they know.
- **Rate-limit counters are in memory**, so they are per process and reset on restart.
- **Throttling reveals account existence.** On password reset, the `409` and `429` OTP responses are produced only for registered, confirmed accounts.
- **No automated security or regression tests** exist, and no dependency-audit process is defined.
- **Transport security is external.** The app serves plain HTTP and expects TLS to be terminated by a reverse proxy (`trust proxy` is set to `1`).

---

## Development Workflow

| Command | What it does |
|---|---|
| `npm run build` | Compiles `src/` to `dist/` with `tsc`. |
| `npm start` | Runs `node dist/index.js`. Set `NODE_ENV` yourself. |
| `npm run start:conc` | Development loop: `tsc --watch` and `nodemon dist/index.js` together, with `NODE_ENV=development`. |
| `npx tsc --noEmit` | Type-check only. It is not an npm script, but `typescript` is installed. |

- **TypeScript settings:** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `module: nodenext`, output to `dist/`.
- **Conventions you will see in the code:** one folder per module (`controller`, `service`, `validation`, `index`), services exported as singletons, repositories extending `MainRepo<T>`, Zod schemas declared as `{ body, params, query }` objects, and handlers wrapped in `responseFormatter`.
- **Not configured:** lint, format and test scripts.

---

## Testing

The repository contains **no automated tests**, no test framework and no coverage tooling. The only automated check available today is that the project compiles (`npm run build` or `npx tsc --noEmit`), which verifies types but not behaviour.

Until tests exist, the practical way to verify a change is to exercise the flows by hand, as shown in [API Usage Examples](#api-usage-examples). The highest-value scenarios to cover first are:

- the OTP limits and the login and rotation rules in `auth` and `user`;
- the booking approval race (two owners' requests competing for one bed) and the bed state transitions;
- the privacy rules of `GET /property/:propertyId`;
- the AI search re-validation in `assistant.service`.

---

## Deployment

The repository does not include a Dockerfile, process manager configuration, or CI/CD workflow, and it does not target a specific hosting provider. A deployment therefore consists of:

1. **Build:** `npm ci && npm run build`.
2. **Configure:** provide the environment variables from [Environment Variables](#environment-variables) in a `src/config/.env.production` file (or any mechanism that creates that file) and set `NODE_ENV=production`. The path is relative to the working directory.
3. **Dependencies:** a reachable MongoDB (`DB_URI_PROD`), a reachable Redis (`REDIS_URI`), the object-storage bucket, the Brevo sender, and optionally the AI service.
4. **Start:** `NODE_ENV=production node dist/index.js` (or `npm start`) from the repository root. The port comes from `PORT` (default 7000) and the server listens on all interfaces.
5. **Proxy:** put a TLS-terminating reverse proxy in front. The app trusts one proxy hop (`trust proxy: 1`), which the rate limiter relies on to see client IPs.

**Operational notes**

- **Redis is mandatory at boot.** The process exits if Redis is unreachable.
- **MongoDB failures are not fatal.** A failed initial connection is only logged, and the server keeps running without a database connection, so monitor the logs and the health of both stores.
- **DNS override.** `connection.db.ts` sets the process DNS servers to `8.8.8.8` and `8.8.4.4`. Keep this in mind on networks that restrict outbound DNS.
- **The first AI index load** is done by an admin calling `POST /assistant/sync`.
- **No health endpoint** beyond `GET /` (the welcome message) and the admin-only `GET /assistant/health`, which checks the AI service.
- **Multiple instances:** rate-limit counters are not shared between processes.

---

## Performance and Scalability

### Implemented optimizations

- **Indexes** for the hot paths: listing filters, owner and student booking lists, bed status per property, notification lists and unread counts, favourites, and group listing. A `2dsphere` index exists for locations.
- **Capped pagination.** `limit` is capped at 50 and applied in the repository as well as in validation.
- **No N+1 queries on listings.** `formatCards` loads beds and favourites for a whole page in two queries, and the owner dashboard and booking lists populate references in the query.
- **Parallel I/O.** Independent queries run under `Promise.all`, for example counters alongside page data.
- **Atomic, conditional writes** for bed holds, group joins and accepts, and booking transitions, so no read-then-write races on capacity.
- **Fire-and-forget AI sync**, so user requests never wait for the AI service, and per-student AI search throttling protects it.
- **Streamed images.** Objects are piped from storage to the response instead of being buffered, with a private one-hour cache header.
- **Redis TTLs** keep OTP and revocation data self-cleaning.

### Possible improvements (not implemented)

- Use a shared store (for example Redis) for rate limiting when running several instances.
- `explore` uses case-insensitive regular expressions on title, area and city. These cannot use the compound index efficiently, so a text or search index would scale better.
- `mine` and `dashboard` load all of an owner's properties to compute counters. Aggregation queries would avoid that for owners with many listings.
- Cache the hottest read endpoints (`recommended`, `recent`) if traffic grows.

---

## Roadmap

No roadmap or issue tracker is included in the repository, so there is no documented list of planned features.

| Status | Items |
|---|---|
| **Implemented** | Everything in [Key Features](#key-features). |
| **In progress** | None documented. |
| **Planned** | None documented. |

**Open items documented in [docs/AI_SYNC_CONTRACT.md](./docs/AI_SYNC_CONTRACT.md)** (to be confirmed with the AI service developer):

1. The metadata value types the index accepts (numbers such as `price` are sent as numbers, and a `422` response identifies the offending field in the log).
2. That the AI side's `available_only` filter matches the `status: "available"` metadata sent for beds.
3. Removing the old sample ids from the AI index. The rebuild endpoint only upserts and never deletes.

**Proposed improvements** (suggestions from this documentation review, not commitments):

- Add automated tests and a CI workflow.
- Publish an OpenAPI document.
- Apply `ALLOWED_ORIGINS` to CORS and add security headers.
- Encrypt `emergencyContact.phone`, and use separate keys for encryption and hashing.
- Make the MongoDB variable per-environment (the app currently always reads `DB_URI_PROD`), and remove the unused config exports.
- Add a Dockerfile and a health endpoint that checks MongoDB and Redis.

---

## Contributing

The repository does not define a contribution policy yet. The following guidelines are suggested, based on how the code is organized today.

1. **Fork** the repository and create a branch from the default branch, for example `feature/booking-reminders` or `fix/otp-limit`.
2. **Set up** your environment as described in [Getting Started](#getting-started).
3. **Follow the existing structure.** A new feature is a module under `src/modules/<name>` with a controller, service, validation file and `index.ts`. Register its router in `src/modules/index.ts` and `src/app.bootstrap.ts`.
4. **Respect the conventions:** use a repository for database access, validate every input with a strict Zod schema, throw the exception classes from `common/exception`, check ownership inside queries, and make state transitions with conditional atomic updates.
5. **Keep the project compiling.** Run `npm run build` (or `npx tsc --noEmit`) before opening a pull request. The strict compiler settings are part of the project's quality bar.
6. **Test what you change.** There is no automated suite yet, so describe in the pull request how you verified the behaviour, and add tests if you introduce a test setup.
7. **Write clear commits.** Short, imperative messages (for example `fix: reject move-in for non-approved bookings`) work well. Conventional Commit prefixes are welcome.
8. **Open a pull request** that explains the problem, the approach, and any API or schema change. Never commit secrets or real `.env.*` files.

---

## License

No `LICENSE` file is included in the repository. The `package.json` file declares the license field as `ISC`, but without a license file that declaration has no accompanying text. Add a `LICENSE` file before publishing the project publicly so that the terms are explicit.

---

<div align="center">

**Sakanak** · backend API for bed-level student housing

</div>
