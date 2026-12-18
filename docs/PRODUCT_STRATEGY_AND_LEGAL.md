# Product Strategy, Business Model & Moroccan Legal Framework — Quantro

Single source of truth for commercial positioning, target ICP, pricing, and legal compliance rules.

---

## 1. Strategic Positioning

Quantro is **not** a generic task board (Trello/Monday/Jira clone). It is a **Field Execution & Probative « Service Fait » Platform** built specifically for **Moroccan technical B2B SMEs (5–150 employees)** to bridge the gap between field completion and invoice payment.

### Core Value Proposition
1. **End WhatsApp & Word chaos**: Field technicians produce structured, photo-backed, norm-compliant intervention reports on mobile (even offline in basements or rural sites) in under 2 minutes.
2. **Unlock cash flow under Moroccan Loi 69-21**: Under Morocco's Payment Delays Law (**Loi 69-21**), the legal invoicing/payment clock starts upon documented delivery of the *« Service Fait »*. Quantro binds every PV to the client's **`N° BC / Marché`** and **`ICE`**, seals it with `SHA-256`, and exports an accounting CSV with the J+30 invoicing deadline ready for Excel Maroc / Sage / Odoo / Manageo.
3. **Eliminate internal fraud & reserve disputes**: Enforce contradictory client reception (initial PV + reserve lifting) without forcing external clients to create accounts/passwords.

---

## 2. Target Verticals (ICP — Moroccan SMEs, 5–150 Employees)

Explicitly excludes multinationals (18-month procurement cycles) and informal micro-contractors. Focuses on 4 high-PV-intensity verticals:
1. **IT, Networks, Fiber & Electronic Security Integrators** (*ISO/IEC 11801 · Fluke/OTDR certification · CNDP CCTV*).
2. **B2B / Industrial Solar PV Installers** (*Loi 82-21 self-production · UTE C 15-712-1 Voc/Isc/Riso/Earth tests*).
3. **HVAC (CVC), Refrigeration & Multi-Technical Maintenance / FM** (*SLA GTI/GTR · ΔT, pressures, amperage*).
4. **Technical Engineering Offices (BET) & Specialized Contractors**.

---

## 3. SaaS Pricing Tiers & Unit Economics

Flat company-tier pricing in **MAD HT / month** (high predictability for Moroccan SMEs):

| Plan | Price (MAD HT/mo) | User Quota (`max_users`) | Target |
| :--- | :--- | :--- | :--- |
| **Starter** | `790 MAD` | 8 users | Small technical teams |
| **Business** *(Core)* | `1 790 MAD` | 25 users | Growing integrators & maintenance SMEs |
| **Enterprise** | `3 490 MAD` | 60 users | Multi-team SMEs with multiple project managers |

- **Gross Margin Design (> 93 %)**: Zero paid external AI APIs, zero paid SMS OTP gateways (avoids ~0.40 MAD/SMS + ANRT sender-ID overhead), zero paid WhatsApp Business APIs (uses free pre-filled `wa.me` links).

---

## 4. Moroccan Legal Compliance Rules (Mandatory)

| Law / Regulation | Product Implementation Rule |
| :--- | :--- |
| **Loi 09-08 (CNDP — Data Protection)** | • **Zero `CIN`** (National ID) fields anywhere in the schema or UI.<br>• **Non-biometric signature pad**: static uniform-width PNG image only; never record pointer pressure, velocity, acceleration, or stroke timing.<br>• **Punctual opt-in GPS**: explicit button click at signature time only; zero continuous employee geolocation tracking. |
| **Loi 43-20 (Electronic Trust Services) & Art. 334 Code de commerce** | • **Explicit unchecked consent checkbox** before signing.<br>• **Deterministic `SHA-256` integrity hash** sealed in DB and printed in the PDF **Certificat d’Intégrité & Journal de Preuve**.<br>• **Strict Draft vs Final separation**: Word `.docx` is locked as soon as a PV is signed or validated; only the sealed PDF is authoritative. |
| **Hybrid Wet-Stamp Reality (« Cachet Humide »)** | • Many Moroccan DAFs and public/industrial clients still require a physical rubber company stamp. Every PV includes a dedicated **wet-stamp scan/photo slot** (`stamped_pv_*`) attachable even after sealing. |
| **Loi 69-21 (Payment Delays)** | • Projects store `client_name`, `client_ice`, `po_number`.<br>• Accounting CSV computes `Date_Service_Fait` and `Limite_Emission_Facture_J30_Loi_69_21` (+30 days). |
