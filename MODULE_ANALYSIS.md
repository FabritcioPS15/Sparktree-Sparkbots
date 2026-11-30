# Module Functionality Analysis

## Frontend Modules

### `auth` - Authentication Module
**Purpose**: User authentication and authorization management.

**Key Files and Functionality**:
- `constants.tsx`: Authentication constants including:
  - `AUTH_HOME_BY_ROLE`: Route mapping by user role (super_admin, admin, empresa, staff, agent)
  - `ROLE_ALLOWED_PREFIXES`: Per-role route access permissions
  - `ROLE_FALLBACK`: Default routes per role
  - `hasRouteAccess()`: Function to check if a role can access a pathname
- `AuthExperience.tsx`: Main authentication experience component
- `components/`: Auth UI components (AuthControls, AuthVisualPanel)
- `forms/`: Authentication forms (LoginForm, RegisterForm, RecoverForm, InvitationForm)
- `pages/`: Profile selection page

**Features**:
- Role-based access control (RBAC)
- Login/logout with Supabase
- Password recovery flow
- Registration with organization provisioning
- Organization selection after login
- Route access control based on user role

---

### `dashboard` - Dashboard Module
**Purpose**: Main dashboard with analytics and metrics visualization.

**Key Files and Functionality**:
- `pages/Dashboard.tsx`: Main dashboard page
- `pages/Analytics.tsx`: Analytics data page
- `components/DashboardHero.tsx`: Hero section with overview
- `components/MetricCard.tsx`: Individual metric display card
- `components/StatCard.tsx`: Statistical card component
- `components/MainChart.tsx`: Primary chart visualization
- `components/AIInsights.tsx`: AI-powered insights display
- `components/ActivityTimeline.tsx`: Activity history timeline
- `components/DashboardCard.tsx`: Generic dashboard card

**Features**:
- Real-time metrics display (clients, deals, revenue)
- AI-generated insights
- Activity timeline tracking
- Interactive charts and graphs
- Customizable dashboard cards

---

### `crm` - Customer Relationship Management Module
**Purpose**: Complete CRM functionality for managing clients, deals, and pipelines.

**Key Files and Functionality**:
- `pages/`: CRM dashboard, Clients, Leads, Organizations, Pipeline, Catalogs, Quotes
- `components/`: CatalogEditor, SendEmailModal

**Features**:
- Client management (create, read, update, delete)
- Deal pipeline management with 6 stages (prospecting → qualification → proposal → negotiation → closed_won → closed_lost)
- Quotes management with items
- Lead tracking and organization
- Pipeline visualization by stage
- Client status tracking (lead, prospect, customer, churned)
- Conversion rate calculation

---

### `billing` - Billing/Subscription Module
**Purpose**: Billing, subscription management, and payment processing.

**Key Files and Functionality**:
- `pages/`: Billing, Payments, Plans, Usage
- Components not separately listed but integrated into pages

**Features**:
- Plan management and display
- Subscription creation and management
- Invoice generation and tracking
- Payment method management
- Usage tracking and quota monitoring
- Feature entitlement checking
- Conversion rate calculations from billing data

---

### `campaigns` - Marketing Campaigns Module
**Purpose**: Marketing campaign creation and management.

**Key Files and Functionality**:
- `pages/Campaigns.tsx`: Main campaigns page
- `components/CreateCampaignModal.tsx`: Campaign creation interface

**Features**:
- Campaign creation and management
- Marketing campaign tracking

---

### `settings` - Settings Module
**Purpose**: Application settings and configuration.

**Key Files and Functionality**:
- `pages/Settings.tsx`: Settings page
- `components/TeamManagement.tsx`: Team management interface
- `components/WorkspaceBranding.tsx`: Workspace branding customization

**Features**:
- Team member management
- Workspace branding (colors, logo, etc.)
- Organization configuration

---

### `ai` - AI Module (Frontend)
**Purpose**: AI provider configuration and interaction.

**Key Files and Functionality**:
- `pages/`: AI provider configuration page

**Features**:
- AI provider setup and configuration
- Model selection
- API key management

---

### `hr` - Human Resources Module
**Purpose**: HR employee management.

**Key Files and Functionality**:
- `pages/`: HR management page

**Features**:
- Employee records management
- HR data tracking

---

### `orders` - Orders Module
**Purpose**: Order management system.

**Key Files and Functionality**:
- `pages/`: Orders management page

**Features**:
- Order processing and tracking
- Order history

---

### `reminders` - Reminders Module
**Purpose**: Reminders and notifications system.

**Key Files and Functionality**:
- `pages/`: Reminders page
- `components/`: Reminder components

**Features**:
- Task/reminder scheduling
- Notification management

---

### `calendar` - Calendar Module
**Purpose**: Calendar and scheduling functionality.

**Key Files and Functionality**:
- `pages/`: Calendar page

**Features**:
- Event scheduling
- Calendar view

---

### `email` - Email Module
**Purpose**: Email management and templates.

**Key Files and Functionality**:
- `pages/`: Email management page

**Features**:
- Email template management
- Email sending functionality

---

### `superadmin` - Superadmin Module
**Purpose**: Super administrator functionality.

**Key Files and Functionality**:
- `pages/`: Superadmin dashboard

**Features**:
- Multi-organization management
- User administration across organizations
- Global settings configuration

---

### `support` - Support Module
**Purpose**: Customer support ticket management.

**Key Files and Functionality**:
- `pages/`: Support tickets page

**Features**:
- Ticket tracking and management
- Customer support workflow

---

### `inbox` - Inbox Module
**Purpose**: Message/inbox management for conversations.

**Key Files and Functionality**:
- `pages/`: Inbox page
- `components/`: Inbox components
- `data/`: Data services
- `utils/`: Utility functions

**Features**:
- Message/conversation management
- Inbox filtering and organization
- Contact management

---

### `knowledge-base` - Knowledge Base Module
**Purpose**: Knowledge base article management.

**Features**:
- Knowledge article creation and organization
- Searchable knowledge base

---

### `system` - System Module (Frontend)
**Purpose**: System-level settings and configuration.

**Features**:
- System configuration
- Application settings

---

## Backend Modules

### `auth` - Authentication Module
**Purpose**: Core authentication and session management.

**Key Files and Functionality** (from `auth.routes.ts`):
- **Login**: `/api/auth/login` - Authenticates users via email/password with Supabase
- **Register**: `/api/auth/register` - Creates new organization and user account
- **Password Recovery**: `/api/auth/recover-password` - Sends password reset link
- **Password Reset**: `/api/auth/reset-password` - Resets password with token
- **Admin Login**: `/api/auth/admin-login` - Development-only single-click admin login
- **Me**: `/api/auth/me` - Returns current user session data
- **Organization selection**: `/api/auth/organizations/select`
- **Organization list**: `/api/auth/organizations`
- **Logout**: `/api/auth/logout`

**Session Management** (from `session.ts`):
- JWT token creation and verification
- Cookie-based session management
- 7-day session TTL
- Role normalization and permission checking

**Features**:
- Role-based access control (super_admin, admin, empresa, staff, agent)
- Multi-organization support
- Session cookie management
- Password recovery and reset flows
- Audit logging of authentication events

---

### `crm` - CRM Module (Backend)
**Purpose**: Complete CRM backend services.

**Key Files and Functionality** (from `crm.routes.ts`):
- **Clients**: CRUD operations for CRM clients
  - GET /clients, POST /clients, PUT /clients/:id, DELETE /clients/:id
- **Deals**: CRUD operations for sales deals
  - GET /deals, POST /deals, PUT /deals/:id, DELETE /deals/:id
- **Pipeline**: GET /pipeline - Returns stages with deals grouped
- **Dashboard**: GET /dashboard - Comprehensive CRM metrics
  - Total clients, deals, potential clients
  - Clients by status (lead, prospect, customer, churned)
  - Deals by stage
  - Total and won value
  - Conversion rate calculation

**Additional File** (`quotes.routes.ts`):
- **Quotes**: Full quote management with items
  - GET /quotes, POST /quotes, PUT /quotes/:id, DELETE /quotes/:id
  - Quote item management (create, replace, delete)

**Features**:
- Client and deal management
- Pipeline stage tracking
- Quote generation and management
- Dashboard metrics with conversion analysis
- Reference validation (ensuring client_id and assigned_to are valid)

---

### `billing` - Billing Module (Backend)
**Purpose**: Complete billing, subscription, and payment processing.

**Key Files and Functionality** (from `billing.routes.ts`):
- **Plans**: GET /plans, GET /plans/:id - Plan catalog management
- **Subscriptions**: POST /subscriptions, GET /subscriptions/:tenantId, PUT /subscriptions/:id, POST /subscriptions/:id/cancel
- **Invoices**: GET /invoices/:tenantId, POST /invoices, POST /invoices/:id/pay
- **Payment Methods**: GET /payment-methods/:tenantId, POST /payment-methods, PUT /payment-methods/:id/default
- **Usage**: POST /usage, GET /usage/:tenantId, GET /limits/:tenantId

**Service Layer** (`billing.service.ts`):
- `billingService.consumeUsage()`: Record usage metrics
- `billingService.getOrganizationEntitlement()`: Get plan features and limits
- `billingService.hasFeature()`: Check if organization has a specific feature
- Usage reservation with quota enforcement
- Plan type normalization and limit calculation

**Plan Catalog** (`plan.catalog` referenced):
- Plan types (starter, professional, enterprise, etc.)
- Feature entitlements per plan type
- Usage limits per plan
- Limit state evaluation (within limit, exceeding, unlimited)

**Features**:
- Subscription lifecycle management
- Invoice generation and payment processing
- Payment method management
- Usage quota tracking and enforcement
- Plan feature detection
- Multi-tenant organization support

---

### `ai` - AI Module (Backend)
**Purpose**: AI provider configuration and management.

**Key Files and Functionality** (from `ai.routes.ts`):
- **GET /providers**: List AI provider configs per organization
- **POST /providers**: Save/create AI provider configuration
- **DELETE /providers/:provider**: Delete AI provider config
- **POST /providers/:tenantId/:provider/test**: Test AI provider connection

**Features**:
- AI provider configuration per organization
- Model selection and setup
- API key storage (masked in responses)
- Connection testing functionality

---

### `system` - System Module (Backend)
**Purpose**: Webhook management and incoming message processing.

**Key Files and Functionality**:

**Webhooks Routes** (`webhooks.routes.ts`):
- **Telegram webhooks**: GET/POST /telegram
- **Instagram webhooks**: GET/POST /instagram (with meta signature verification)
- **TikTok webhooks**: GET/POST /tiktok
- **Facebook Messenger webhooks**: GET/POST /facebook_messenger
- **Mercado Libre webhooks**: GET/POST /mercadolibre

**WhatsApp Webhook Controller** (`webhookController.ts`):
- **verifyWebhook**: WhatsApp webhook verification with multi-tenant token validation
- **handleIncomingWebhook**: Main WhatsApp webhook handler
  - HMAC signature verification
  - Account update events handling
  - Incoming message processing
  - Contact management (upsert)
  - Conversation management (create/update)
  - Message deduplication
  - Media download and upload to Supabase Storage
  - Bot flow processing integration

**Key Features**:
- Multi-platform webhook support (WhatsApp, Instagram, Telegram, TikTok, Mercado Libre)
- WhatsApp Cloud API integration
- QR code-based WhatsApp integration
- Meta webhook signature verification
- Multi-tenant token validation
- Media processing and storage
- Contact and conversation management
- Deduplication of messages
- Bot flow engine integration

---

### `admin` - Admin Module (Backend)
**Purpose**: Administrative tools and services.

**Key Files and Functionality** (from `admin.routes.ts` and `adminService.ts`):
- Not fully explored in detail, but includes admin-specific routes and services

**Features**:
- Administrative user management
- System configuration tools
- Reporting and analytics tools

---

### `analytics` - Analytics Module (Backend)
**Purpose**: Analytics data and metrics.

**Key Files and Functionality** (from `analytics.routes.ts`):
- Analytics routes for metric tracking

**Features**:
- Metrics collection and reporting
- Data analysis endpoints

---

### `audit` - Audit Module (Backend)
**Purpose**: Audit logging and tracking.

**Key Files and Functionality** (from `audit.routes.ts` and `auditLogService.ts`):
- Audit log service for tracking events
- Authentication event logging (login, register, etc.)

**Features**:
- Event logging for security and compliance
- User action tracking
- System event recording

---

### `integrations` - Integrations Module (Backend)
**Purpose**: Third-party platform integrations.

**Key Files and Functionality**:
- **meta/**: Meta (Facebook/Instagram) integration services
- **platform/**: Platform services
- **multiWhatsApp.routes.ts** and **multiWhatsAppService.ts**: Multi-WhatsApp management
- **qr.routes.ts**: QR code WhatsApp onboarding
- **whatsappConnections.routes.ts**: WhatsApp connection management
- **whatsappQR.routes.ts**: Whats QR onboarding routes
- **whatsappQRService.ts**: WhatsApp QR service
- **whatsappService.ts**: WhatsApp service base
- **whatsappCloudService.ts**: WhatsApp Cloud API service
- **multiPlatformService.ts**: Multi-platform message handling

**Features**:
- Meta (Facebook/Instagram) API integration
- WhatsApp Cloud API integration
- WhatsApp QR code onboarding
- Multi-WhatsApp number management
- Platform-agnostic message handling
- Webhook verification and processing

---

### `knowledge` - Knowledge Module (Backend)
**Purpose**: Knowledge base management.

**Key Files and Functionality** (from `knowledge.routes.ts`):
- Knowledge base routes and services

**Features**:
- Knowledge article management
- Search functionality

---

### `leads` - Leads Module (Backend)
**Purpose**: Lead management system.

**Key Files and Functionality** (from `leads.routes.ts`):
- Lead management routes

**Features**:
- Lead tracking and qualification
- Lead source tracking

---

### `notifications` - Notifications Module (Backend)
**Purpose**: Notification system.

**Key Files and Functionality** (from `notifications` directory):
- Notification management services

**Features**:
- User notifications
- Alert system
- Message notifications

---

### `onboarding` - Onboarding Module (Backend)
**Purpose**: Organization onboarding and setup.

**Key Files and Functionality** (from references in `auth.routes.ts`):
- Organization provisioning service

**Features**:
- New organization setup
- Plan selection during onboarding
- Initial configuration

---

### `promotions` - Promotions Module (Backend)
**Purpose**: Promotions and discount management.

**Key Files and Functionality** (from `promotions` directory):
- Promotion management routes

**Features**:
- Coupon/discount code management
- Promotion tracking

---

### `templates` - Templates Module (Backend)
**Purpose**: WhatsApp message templates.

**Key Files and Functionality** (from `templates` directory):
- Template management routes

**Features**:
- WhatsApp message template management
- Template approval workflow

---

### `users` - Users Module (Backend)
**Purpose**: User management.

**Key Files and Functionality** (from `users` directory):
- User management routes and services

**Features**:
- User CRUD operations
- Role and permission management
- User profile management

---