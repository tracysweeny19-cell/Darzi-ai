# Darzi AI — Master product specification and implementation prompts

## Product decisions
- A multi-tenant subscription SaaS for Pakistani tailoring shops, expandable to other markets.
- Three independent experiences: platform owner (super admin), tailor/shop staff, customer.
- One responsive PWA, also usable in a desktop browser. Public marketing website and password-based access initially; verified SMS OTP is a production integration.
- Experimental target: Hostinger Business hosting. Commercial rollout: Cloud hosting after load and security checks.
- Initial currency PKR; store money as integer minor units for settlement-grade production. Every shop's records are isolated.
- AI never guesses missing measurements. Every AI extraction is a draft; tailor explicitly checks and submits.
- Provider keys are server-side; never include secrets in frontend bundles or source archives. A customer's recordings are processed only with consent and are not retained by default.
- Customers pay their tailor, not the SaaS subscription. Tailors pay platform base subscription and metered AI usage. The platform's invoice is separate from tailor/customer order receipts.

## Phase prompts (execute in order; do not change phase without regression checks)
1. **Foundation and deployment:** build the responsive design system, landing page, routes, persistent database, setup configuration, production migration plan, web manifest, error states, and deployment instructions. Establish reproducible local tests and no hardcoded credentials.
2. **Authentication & tenant isolation:** implement administrator provisioning, shop registration/approval, role-aware sign-in, sessions, password reset integration, shop isolation, customer login, staff roles, activity log. Prove cross-shop and cross-customer access is denied.
3. **Tailor operations:** create customer lookup, reusable garment/measurement templates and custom fields, manual order entry/edit, advance/balance, status transitions, delivery dates, notes, garment reference attachment, order search, receipts, dashboard and basic financial reports. Add employee/branch permissions in the next iteration.
4. **Customer portal:** link authenticated customers to their own orders; track status, delivery, measurements, invoice, repeat-order request, contact, ratings. Customers cannot change order fees, measurements or status. Integrate verified SMS OTP before public onboarding.
5. **Voice & AI:** implement consent-aware microphone recording and playback, transcription upload, editable transcript, structured extraction, field confidence/missing data, validation and review. Use a server-side provider or adapter, no direct browser API secret. Meter actual provider usage, request IDs, costs, retries and limits. When unconfigured, display honest disabled/unavailable state; no fictional AI data.
6. **Subscription, credits and invoices:** maintain configurable monthly plans, subscriptions, effective dates, credit allocations, audio seconds and token counts, immutable usage event IDs, integer PKR balances, idempotent billing, monthly invoice history, usage limits, reminders, renewal/grace/cancellation states and payment reconciliation. Clearly separate estimates from finalized paid invoices. Never count demo usage as real usage.
7. **Super admin:** include shops/approval/status, user counts, actual orders, subscriptions, plan configuration, API usage and cost, invoice history, support, audit/activity, configuration, exports and reporting. Exclude raw customer PII from aggregate overview unless needed and access is authorized.
8. **Production integrations:** attach OpenAI (or authorized provider), verified SMS/email/WhatsApp, chosen Pakistan-compatible payment gateway with signed webhooks, recurring payment where supported, password recovery, notifications, object storage for attachments and backup automation. Test actual provider callbacks in sandbox. These cannot be enabled without selected service accounts/keys.
9. **Quality and deployment:** test desktop/mobile, order creation/edit, authentication, isolation, error states, PWA, billing accuracy/idempotency, database restore, HTTPS, session security, rate limits, accessibility. Deploy to a temporary Business-hosting subdomain, verify live functionality, then migrate to Cloud hosting following user approval.

## Acceptance checklist
- [ ] Public website and all three responsive panels with real server data.
- [ ] Shop and customer accounts with verified identity; secure account recovery.
- [ ] Tenant-isolated orders, reusable measurements, customer search and tracking.
- [ ] Manual confirmation before saving AI results; no blind automation.
- [ ] Voice upload/transcription/extraction tested against real provider.
- [ ] Actual usage ledger, plan management, billing cycle, invoices, credits and limits.
- [ ] Payment provider test and reconciliation; notifications and OTP test.
- [ ] Security, backup/restore, private data handling, responsive browser tests.
- [ ] Hostinger Business deployment verified; Cloud migration plan.

## Integrations needed only for live operation
Hostinger hPanel deployment access or user-assisted deployment; domain/subdomain; database connection credentials; private API key; verified OTP/messaging provider; payment sandbox credentials and webhook secret; support email; legal/business information for public policies. Do not put credentials in a chat or distributable file.

## Current checkpoint
- Foundations and core three-role prototype implemented locally using Node.js + SQLite + responsive plain JavaScript. Production MySQL migration remains open.
- Core order/tenant integration tests pass, including mock AI usage metering.
- Browser checks blocked by missing Chromium executable; live Hostinger, real AI, payments, OTP and all production hardening remain open.
- Invoice generation is an experimental manual workflow; historical subscription snapshots, reconciliation and real recurring billing must be completed before use.
- The exact commercial subscription prices, provider and target geography are not finalized.
