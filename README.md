# Darzi AI — experimental working prototype (0.1)

This package is a **local pilot**, not the final commercial SaaS. It provides a Node.js backend and responsive vanilla JavaScript frontend with three distinct role-based portals. The initial prototype uses SQLite to make local testing dependency-free; the planned production deployment uses MySQL and will need a migration and verification on your Hostinger plan. No API or payment key is included.

## Start locally
Requires Node.js 22.13 or newer with `node:sqlite` support. The test environment uses Node.js 24. No npm dependencies required.

Linux/macOS:
```sh
export ADMIN_EMAIL='your-admin@example.com'
export ADMIN_PASSWORD='choose-a-long-unique-password'
export COOKIE_SECURE=false
npm start
```
Use a private unique password of 12 or more characters. Visit http://localhost:3000. The initial admin is created only on first startup. For an HTTPS deployment, remove COOKIE_SECURE=false or set it to true. Set DATA_DIR to a persistent writable private storage directory (outside the public web root). Never expose the database file.

## Test the three roles
1. Log in as the administrator. Open Shops and create a tailor account.
2. Sign out, log in as the tailor. Open Customers and create an account for a test customer; share test credentials privately.
3. Open New order, link that customer, fill in garment and measurements manually, and confirm the review checkbox.
4. Save the order and change its status from Orders.
5. Sign out and log in as the customer. Only linked orders are visible.
6. Admin can see aggregate metrics, configure new plans, assign plans, view activity and record independently confirmed invoice payments.
7. Billing shows monthly base and metered usage. No actual money is charged by this prototype.

## AI adapter contract
Set `AI_ENDPOINT` and optionally `AI_KEY` as *server environment variables*. This is a custom adapter endpoint, not a raw OpenAI API URL. Implement the adapter with the selected provider before activating. Audio is browser-recorded after consent; server sends audio base64 or transcript, content type, and a schema. The adapter must return:
```json
{"draft":{"customer":"Ahmed","phone":"03001234567","garment":"Shalwar Kameez","measurements":{"chest":42},"fee":1500},"transcript":"Ahmed, chest 42 inches","usage":{"seconds":60,"tokens":1000,"cost_paisa":50}}
```
All counters must be genuine provider-derived usage or documented calculated cost, never invented. The adapter should enforce request size/rate limits, authorization and provider-side idempotency. AI output populates a draft; nothing is saved until the tailor verifies. No raw audio is persisted by Darzi AI. Consent is required; provider retention settings still need review.

## Hostinger experiment
Target Node.js runtime 22.13+ (24 preferred), HTTPS, environment variables, and persistent private data storage. Upload the source archive via the Hostinger Node.js web-app deployment workflow if available on your exact plan; startup command is `npm start`. Hostinger runtime version and storage behavior have not been confirmed on your account. If storage is not persistent, do not use SQLite for real accounts. MySQL migration, backup routines, and actual hosting verification remain required before onboarding real customers.

## Tests
```sh
npm test
```
Integration test uses a temporary database, two separate shops, two customer accounts, order creation/edit/status, cross-tenant rejection, admin role access, mock AI adapter metering, duplicate completed-request rejection, and suspension/session revocation. All backend tests passed locally. The AI test uses a mock, not real provider API calls. Browser smoke testing was attempted but the installed Chromium binary is missing in the test environment; visual and microphone behavior is not verified.

## Not yet production-ready
Live OpenAI adapter; MySQL migration; verified OTP/email/password recovery; payment gateway and signed webhook; automated recurring invoices and subscription state history; credit wallet/limits; usage concurrency and reconciliation, provider timeout handling and historical plan snapshots; SMS/WhatsApp; staff/branch roles; custom templates and garment reference uploads; customer repeat requests/reviews; complete policies, backups, security review, visual browser testing and live Hostinger deployment. The prototype's manual month-end invoice tool uses current plan and state, and is **not suitable for real billing when plans change**. Do not onboard real customers or charge money until these items are completed. Initial plan prices and usage rates are illustrative only.

The full phase-by-phase development specification is in MASTER-PLAN.md.
