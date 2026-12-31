# NimbusLab — Mini IaaS Cloud Management Console

![NimbusLab Architecture Diagram](./docs/architecture-diagram.png)

---

## 1. Project Overview

| Field | Details |
| :--- | :--- |
| **Project Name** | NimbusLab – Mini IaaS Cloud Management Console |
| **Student Name** | `[YOUR_NAME]` |
| **Roll Number** | `[YOUR_ROLL_NUMBER]` |
| **Institution** | ABES Engineering College (Cloud Hackathon 2026) |
| **Problem Chosen** | Problem 1 — Mini IaaS Console |
| **One-Line Summary** | Simulated IaaS console managing VMs, host placement, live migration, and usage-based billing. *(12 words)* |

> **Important Note:** All physical hosts, virtual machines, IP addresses, power estimates, and INR billing amounts are **simulated** for educational purposes. No real hypervisors are launched and no real money is charged.

---

## 2. System Parameters

Every system parameter below is defined in **one central configuration file** — [`backend/src/config/cloudConfig.js`](./backend/src/config/cloudConfig.js) — and is **never hardcoded** across services, models, or the frontend UI (the frontend fetches the active configuration from `GET /api/settings`).

| Parameter | Value |
| :--- | :--- |
| **Physical Hosts** | `4` (`host-1`, `host-2`, `host-3`, `host-4`) |
| **CPU Cores per Host** | `16` physical cores |
| **RAM per Host** | `32 GB` |
| **CPU Overcommit Ratio** | `1.5x` |
| **Virtual CPU Capacity per Host** | `24 vCPU` (`16 × 1.5`) |
| **Total Cluster Capacity** | `64` physical cores / `96 vCPU` / `128 GB RAM` |
| **RAM Overcommit** | **Not allowed** (`allowRamOvercommit: false`) |
| **Default Placement Policy** | `Best-Fit` |
| **Alternative Placement Policy** | `First-Fit` |
| **CPU Billing Rate** | `₹3` per vCPU-hour |
| **RAM Billing Rate** | `₹0.50` per GB-hour |
| **Supported OS Images** | Ubuntu 24.04, Ubuntu 22.04, Debian 12, Windows Server 2022 |

**Billing Formula (computed strictly from VM `Running` lifecycle event timestamps):**

- **CPU Cost** = `vCPU × Running Hours × ₹3`
- **RAM Cost** = `RAM (GB) × Running Hours × ₹0.50`
- **Total Bill** = `CPU Cost + RAM Cost`

---

## 3. Technical Architecture

Editable vector source: [`docs/architecture-diagram.svg`](./docs/architecture-diagram.svg) | Raster image: [`docs/architecture-diagram.png`](./docs/architecture-diagram.png)

### Stack & Hosting

| Layer | Technology | Where It Runs | Purpose |
| :--- | :--- | :--- | :--- |
| **Frontend** | React 18, Vite, Tailwind CSS, Lucide React, Recharts | **Vercel** (Free Tier) | Responsive dark-navy cloud management dashboard, charts, heatmap, and interactive VM workflows. |
| **Backend** | Node.js 22, Express.js, JWT, bcryptjs | **Render** (Free Web Service) | REST API, RBAC, tenant isolation, atomic host scheduling, lifecycle engine, live migration, billing metering, consolidation, and auto-scaling. |
| **Database** | MongoDB Atlas M0 + Mongoose ODM | **MongoDB Atlas** (Free M0 Tier) | Persistent storage for Users, Tenants, Hosts, VirtualMachines, VMEvents, BillingRecords, AutoScalingGroups, HostMetrics, and SystemSettings. |
| **AI Assistant (Optional)** | Hugging Face Inference API (with built-in rule-based fallback) | External Free API / Local Node.js | Suggests OS, vCPU, and RAM from natural-language lab descriptions without bypassing host validation. |

### Service Model: IaaS vs. PaaS vs. SaaS

**NimbusLab simulates an Infrastructure as a Service (IaaS) platform** while itself being deployed using PaaS/SaaS cloud hosting:

- **What NimbusLab models (IaaS):** Tenants self-service virtualized compute primitives (vCPU, RAM, OS image), control power lifecycle states (`Running`, `Stopped`, `Terminated`), and pay strictly for consumed compute time. Underneath, the cloud provider layer manages physical host scheduling (`Best-Fit` / `First-Fit`), CPU overcommit (`1.5x`), live migration, and workload consolidation.
- **How NimbusLab itself is hosted (PaaS + DBaaS):** The Express API runs on Render (PaaS), the static React build deploys via Vercel (frontend PaaS/CDN), and data lives in MongoDB Atlas (managed DBaaS), eliminating OS patching and infrastructure management for the application itself.

### Concurrency Safety

Host allocation uses **conditional atomic single-document updates** (`Host.findOneAndUpdate` with `$expr` preconditions checking `freeVcpu >= vcpu` and `freeRamGb >= ramGb`). This guarantees strict race-condition safety during simultaneous VM requests across standalone MongoDB, replica sets, and MongoDB Atlas M0 free tier — with automatic compensation if a subsequent VM document write fails.

---

## 4. Proof of Zero Cost

All services selected for NimbusLab run strictly on free tiers with no payment card required:

| Service | Tier | Card Required? | Purpose |
| :--- | :--- | :--- | :--- |
| **GitHub** | Free | No | Source code repository & CI/deploy trigger |
| **Vercel** | Hobby (Free) | No | Frontend static build & global CDN |
| **Render** | Free Web Service | No | Backend Node.js REST API (sleeps on idle) |
| **MongoDB Atlas** | M0 Shared Sandbox (512 MB, Free) | No | Persistent MongoDB database |
| **Hugging Face Inference** *(optional)* | Free Tier (or disabled — rule-based fallback) | No | Optional AI VM spec recommender |

> **Student Confirmation Checklist (update truthfully before final submission):**
> - [ ] No credit or debit card was entered on Vercel, Render, MongoDB Atlas, or Hugging Face.
> - [ ] No paid plan or paid free-trial was activated.
> - [ ] Attach free-tier billing dashboard screenshots if requested by evaluators.

---

## 5. Scaling to 800 Users

If NimbusLab scaled from a hackathon demo to **800 concurrent college users**:

### Expected Bottlenecks
1. **Render Free Tier cold starts & single instance:** One free Node.js container sleeps after inactivity and cannot sustain high concurrent API bursts or background `setInterval` ticks across replicas.
2. **MongoDB Atlas M0 limits:** Shared CPU/IOPS, max 500 connections, and 512 MB storage limit. `VMEvent` and `HostMetric` collections grow fastest over time.
3. **Billing recalculation cost:** Computing bills by scanning all `VMEvent` rows on every request slows down as VM history grows to thousands of events.
4. **Hot document contention:** Conditional updates on only 4 host documents serialize concurrent allocations.

### Scaling & Elasticity Strategy
1. **Horizontal API Scaling:** Run multiple stateless Express instances behind a load balancer (JWT auth requires zero server-side sticky sessions). Move periodic metric snapshotting and auto-scaling checks out of web servers into a dedicated worker/cron job.
2. **Database Scaling:** Upgrade Atlas tier (or shard by `tenantId`), maintain compound indexes (`{ vmId: 1, timestamp: 1 }`, `{ tenantId: 1, status: 1 }`), add **TTL indexes** on `HostMetric` (e.g., retain 30 days), and use **pre-aggregated `BillingRecord` rollups** (only scanning events since the last closed billing checkpoint).
3. **Caching & Read Offloading:** Serve `GET /api/hosts/stats` and dashboard charts via Redis/in-memory short-TTL cache (2–5 seconds) and MongoDB read replicas.
4. **Cluster & Queue Elasticity:** Replace direct synchronous placement with a lightweight job queue (e.g., BullMQ/SQS) for burst VM creation events, and partition hosts into availability zones/racks so concurrent allocations rarely contend on the same host document.
5. **Serverless Frontend:** Vercel automatically scales static React assets globally via edge CDN with zero extra infrastructure.

---

## 6. Setup and API

### Local Setup

```bash
# 1. Clone the repository
git clone https://github.com/neha-0858/claudproject-.git
cd claudproject-

# 2. Install backend and frontend dependencies
npm run install:all

# 3. Configure environment variables
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
# Edit backend/.env with your MongoDB Atlas URI, JWT_SECRET, and ROLL_NO

# 4. (Optional) Seed demo tenants, VMs, and utilization heatmap history
npm run seed

# 5. Run automated tests (uses mongodb-memory-server automatically)
npm test

# 6. Start backend (port 5000) and frontend (port 5173) in separate terminals
npm run dev:backend
npm run dev:frontend
```

### Environment Variables

**Backend (`backend/.env`):**

| Variable | Description | Example |
| :--- | :--- | :--- |
| `PORT` | HTTP port for Express server | `5000` |
| `NODE_ENV` | Runtime mode | `development` / `production` |
| `MONGODB_URI` | MongoDB Atlas connection string | `mongodb+srv://...` |
| `JWT_SECRET` | Secret key used to sign JWT tokens | `<min-32-char-random-string>` |
| `JWT_EXPIRES_IN` | Token expiry duration | `24h` |
| `CORS_ORIGIN` | Allowed frontend origin(s), comma-separated | `https://your-app.vercel.app` |
| `ROLL_NO` | Student roll number returned by `GET /health` | `2200320100XXX` |
| `GIT_COMMIT` | Optional commit SHA override (`RENDER_GIT_COMMIT` auto-detected) | `` |
| `ADMIN_EMAIL` | Bootstrapped administrator email | `admin@nimbuslab.edu` |
| `ADMIN_PASSWORD` | Bootstrapped administrator password | `<strong-password>` |
| `ADMIN_NAME` | Bootstrapped administrator display name | `NimbusLab Administrator` |
| `SEED_DEMO_DATA` | Auto-seed sample labs & VMs if DB is empty | `false` / `true` |
| `METRIC_INTERVAL_SECONDS` | HostMetric snapshot interval | `300` |
| `HF_API_KEY` | Optional free Hugging Face Inference token | *(optional)* |
| `HF_MODEL` | Optional HF model ID | `mistralai/Mistral-7B-Instruct-v0.2` |

**Frontend (`frontend/.env`):**

| Variable | Description | Example |
| :--- | :--- | :--- |
| `VITE_API_URL` | Base URL of deployed backend API | `http://localhost:5000` |

### Complete REST API Reference

| Method | Endpoint | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Returns `{ roll_no, problem, commit, status, database, timestamp }` |
| `POST` | `/api/auth/register` | Public | Registers a new Tenant workspace + user (always `tenant` role) |
| `POST` | `/api/auth/login` | Public | Authenticates user and returns signed JWT |
| `GET` | `/api/auth/me` | Auth | Returns current user and tenant profile |
| `GET` | `/api/settings` | Auth | Returns active placement policy & central `cloudConfig` |
| `PATCH` | `/api/settings/policy` | Admin | Switches active placement policy (`Best-Fit` / `First-Fit`) |
| `GET` | `/api/hosts` | Auth | Lists all 4 physical hosts with used/free CPU & RAM |
| `GET` | `/api/hosts/stats` | Auth | Returns cluster-wide CPU, RAM, and VM counts |
| `GET` | `/api/hosts/metrics` | Auth | Returns time-series `HostMetric` heatmap matrix |
| `POST` | `/api/hosts/metrics/snapshot` | Admin | Captures an immediate host utilization snapshot |
| `POST` | `/api/hosts/consolidate` | Admin | Packs VMs onto fewer hosts, powers off empty hosts, estimates energy savings |
| `POST` | `/api/hosts/:id/power` | Admin | Powers an empty host `on` or `off` |
| `GET` | `/api/vms` | Auth | Lists VMs (strictly scoped to own tenant for non-admins) |
| `GET` | `/api/vms/:id` | Auth (Owner/Admin) | Returns VM details and live event-based billing breakdown |
| `POST` | `/api/vms` | Auth | Creates VM using active placement policy (returns `409` with exact reason if full) |
| `PATCH` | `/api/vms/:id` | Auth (Owner/Admin) | `action`: `start`, `stop`, `terminate`, or admin `migrate` |
| `POST` | `/api/vms/:id/migrate` | Admin | Live migrates a `Running` VM to `targetHostId` |
| `DELETE` | `/api/vms/:id` | Auth (Owner/Admin) | Permanently terminates a VM and releases resources |
| `GET` | `/api/tenants` | Admin | Lists all tenants with VM counts, live usage, and billing totals |
| `GET` | `/api/tenants/:id` | Auth (Owner/Admin) | Gets tenant profile (enforces isolation) |
| `GET` | `/api/tenants/:id/bill` | Auth (Owner/Admin) | Calculates tenant bill strictly from `Running` event timestamps |
| `GET` | `/api/tenants/:id/activity` | Auth (Owner/Admin) | Lists recent audit events for a tenant |
| `GET` | `/api/billing/summary` | Auth | Aggregated billing summary + monthly chart series |
| `GET` | `/api/billing/records` | Auth | Persisted closed `BillingRecord` ledger |
| `GET` | `/api/events` | Auth | Persistent `VMEvent` logs (filterable by `eventType`, `vmId`, `hostId`) |
| `GET` | `/api/autoscaling` | Admin | Lists Auto Scaling Groups |
| `POST` | `/api/autoscaling` | Admin | Creates a new Auto Scaling Group |
| `PATCH` | `/api/autoscaling/:id` | Admin | Updates threshold, maxVms, cooldown, or enabled status |
| `DELETE` | `/api/autoscaling/:id` | Admin | Deletes an Auto Scaling Group |
| `POST` | `/api/autoscaling/:id/evaluate` | Admin | Evaluates CPU threshold & cooldown and scales out if eligible |
| `POST` | `/api/ai/recommend` | Auth | Suggests OS, vCPU, RAM from workload prompt (HF API or rule-based fallback) |

---

## 7. Important Links

| Resource | Link |
| :--- | :--- |
| **Live Demo (Vercel)** | `https://YOUR-FRONTEND.vercel.app` *(update after deploying)* |
| **Backend Health Endpoint (Render)** | `https://YOUR-BACKEND.onrender.com/health` *(update after deploying)* |
| **GitHub Repository** | https://github.com/neha-0858/claudproject- |
| **Demo Video** | `https://YOUR-DEMO-VIDEO-LINK` *(update after recording)* |

---

## 8. Declaration

I declare that **NimbusLab – Mini IaaS Cloud Management Console** is my individual submission for **Cloud Hackathon 2026** at ABES Engineering College.

**AI Tools Used:**
- Used AI coding assistance (Antigravity / Gemini) to scaffold the Express/Mongoose backend, React/Tailwind dashboard components, automated test suite, architecture diagram, and documentation draft. All system parameters, algorithms, test cases, and deployment settings should be reviewed and understood personally before the viva.
