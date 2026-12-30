// Fictional outdoor retailer "Nordhike". Used ONLY for the test set: never generate training data from it.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import type { Asset, Environment, Field, Kind } from "../app/core/catalogue.ts";

const hex = (s: string) => createHash("sha256").update(`nordhike:${s}`).digest("hex");
const guid = (s: string) => hex(s).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*/, "$1-$2-$3-$4-$5");
const num = (s: string) => String(100000 + (parseInt(hex(s).slice(0, 8), 16) % 900000));

// name | key | folder | sendable field | fields: * primary key, ! required, =default, Type(length), {known values, _ for space}
const C = "{SE|NO|DK|FI|DE}";
const DES = `
Customer Master | DE_CUSTOMER_MASTER | Master Data | SubscriberKey | SubscriberKey*:Text(50) EmailAddress!:EmailAddress FirstName:Text(80) LastName:Text(80) Country:Text(2)${C} EmailConsent:Boolean LoyaltyTier:Text(20){Bronze|Silver|Gold} CreatedDate:Date
Customer Master_OLD | DE_CUSTOMER_MASTER_OLD | Archive | SubscriberKey | SubscriberKey*:Text(50) EmailAddress:EmailAddress Country:Text(50)
Customer Preferences | DE_PREFERENCES | Master Data | SubscriberKey | SubscriberKey*:Text(50) HomeCountry:Text(2)${C} PreferredMarket:Text(2)${C} MarketingConsent:Boolean PartnerConsent:Boolean
Newsletter Subscribers Sweden | DE_NEWS_SWE | Newsletter | SubscriberKey | SubscriberKey*:Text(50) EmailAddress!:EmailAddress SignupDate:Date Source:Text(50)
Newsletter Subscribers Germany | DE_NEWS_GER | Newsletter | SubscriberKey | SubscriberKey*:Text(50) EmailAddress!:EmailAddress SignupDate:Date Source:Text(50)
Purchase History | DE_PURCHASES | Commerce | SubscriberKey | OrderID*:Text(30) SubscriberKey!:Text(50) OrderDate!:Date OrderStatus:Text(20){OPEN|SHIPPED|RETURNED} Amount:Decimal(18) StoreCountry:Text(2)${C} ShippingCountry:Text(2)${C}
Invoices | DE_INVOICES | Commerce | - | InvoiceID*:Text(30) SubscriberKey!:Text(50) EmailAddress:EmailAddress InvoiceDate!:Date Currency!=SEK:Text(3){SEK|NOK|EUR} Total!:Decimal(18) BillingCountry:Text(2)${C} ShippingCountry:Text(2)${C}
Event Registrations | DE_EVENT_REG | Events | SubscriberKey | RegistrationID*:Text(30) SubscriberKey!:Text(50) EmailAddress:EmailAddress EventName!:Text(80){Bergen_Trail_Day|Bergen_Winter_Expo|Oslo_Ski_Fest} EventCity:Text(60){Bergen|Oslo} RegistrationDate:Date EventDate!:Date Attended:Boolean
Email Consent | DE_EMAIL_CONSENT | Consent | SubscriberKey | SubscriberKey*:Text(50) ConsentStatus!:Text(20){ACTIVE|PENDING|WITHDRAWN} ConsentDate:Date ConsentSource:Text(50)
SMS Consent | DE_SMS_CONSENT | Consent | SubscriberKey | SubscriberKey*:Text(50) SmsStatus!:Text(20){OPTED_IN|OPTED_OUT} ConsentDate:Date
Product Reviews | DE_REVIEWS | Commerce | SubscriberKey | ReviewID*:Text(30) SubscriberKey:Text(50) ProductSKU!:Text(20){TENT-204|BOOT-118|PACK-330} Rating!:Number{1|2|3|4|5} ReviewDate:Date
Store Locations | DE_STORES | Master Data | - | StoreID*:Text(10) StoreName!:Text(100) City:Text(60){Gothenburg|Oslo|Bergen|Aarhus} Country:Text(2)${C} OpeningDate:Date
Winter Sale Audience | DE_WINTER_AUD | Campaigns | SubscriberKey | SubscriberKey*:Text(50) EmailAddress!:EmailAddress Segment:Text(30) Wave:Number{1|2|3}
Winter Sale Exclusions | DE_WINTER_EXCL | Campaigns | SubscriberKey | SubscriberKey*:Text(50) ExclusionReason:Text(100)
Welcome Email | DE_WELCOME_CONTENT | Content Data | - | Locale*:Text(5) SubjectLine!:Text(200) Headline:Text(200) CTAUrl:Text(500)
Web Leads | DE_WEB_LEADS | Leads | EmailAddress | LeadID*:Text(30) EmailAddress!:EmailAddress Country:Text(2)${C} LeadSource:Text(50){Webinar|Search|Partner} CreatedDate:Date
Loyalty Members | DE_LOYALTY | Master Data | SubscriberKey | MemberID*:Text(20) SubscriberKey!:Text(50) Tier:Text(20) PointsBalance:Number JoinDate:Date
Loyalty Members | DE_LOYALTY_DK | Market DK | SubscriberKey | MemberID*:Text(20) SubscriberKey!:Text(50) Tier:Text(20) PointsBalance:Number
Rental Bookings | DE_RENTALS | Commerce | SubscriberKey | BookingID*:Text(30) SubscriberKey!:Text(50) EmailAddress:EmailAddress PickupDate!:Date ReturnDate:Date BookingStatus:Text(20){CONFIRMED|CANCELLED|RETURNED} StoreCity:Text(60){Gothenburg|Oslo|Bergen|Aarhus}
Gold Customers | DE_GOLD_CUSTOMERS | Segments | SubscriberKey | SubscriberKey*:Text(50) EmailAddress!:EmailAddress LoyaltyTier:Text(20){Bronze|Silver|Gold}
Identity Bridge | DE_ID_BRIDGE | Master Data | - | ContactKey*:Text(50) SubscriberKey*:Text(50) MobileNumber:Phone
Contacts - 2023-04-11T081522317 | 7F2C41D0-SYNC | Synchronized | - | Id*:Text(18) Email:EmailAddress MailingCountry:Text(80)
`;
const line = (s: string) => s.trim().split("\n").map((l) => l.split(" | ").map((x) => x.trim()));
const fields = (s: string): Field[] => s.split(" ").map((f) => {
  const [, name, mark, def, type, length, values] = f.match(/^(\w+)([*!]?)(?:=(\w+))?:(\w+)(?:\((\d+)\))?(?:\{(.+)\})?$/)!;
  const list = values?.split("|").map((v) => (name === "SmsStatus" ? v : v.replaceAll("_", " ")));
  return { name, type, ...(length && { length: +length }), ...(mark === "*" && { primaryKey: true }), ...(mark && { required: true }), ...(def && { default: def }), ...(list && { values: list }) };
});
const des: Asset[] = line(DES).map(([name, key, folder, send, f]) =>
  ({ kind: "data_extension", name, key, id: guid(key), folder, businessUnit: key.endsWith("_DK") ? "Denmark" : "Nordic",
    deType: key === "DE_GOLD_CUSTOMERS" ? "filtered" as const : folder === "Synchronized" ? "synchronized" as const : "standard" as const,
    ...(key === "DE_GOLD_CUSTOMERS" && { source: "Customer Master" }), ...(key === "DE_REVIEWS" && { shared: true }), ...(send !== "-" && { sendableField: send }), fields: fields(f) }));

const others = (kind: Kind, text: string): Asset[] => line(text).map(([name, folder, status]) => ({
  kind, name, key: `${kind}:${name}`, id: ["email", "content_block", "template"].includes(kind) ? num(kind + name) : guid(kind + name), folder,
  ...(status && kind !== "journey" && { status }),
  ...(kind === "journey" && { versions: status.split(",").map((v) => ({ version: +v.split(":")[0], status: v.split(":")[1] })) }),
}));
const assets = [
  ...des,
  ...others("email", "Welcome Email | Welcome Series\nWinter Sale Teaser | Winter Sale 2026\nWinter Sale Reminder | Winter Sale 2026\nRental Confirmation | Transactional\nReview Request | Transactional"),
  ...others("content_block", "Footer Sweden | Footers\nFooter Germany | Footers\nHeader Logo | Brand Blocks\nLoyalty Banner | Brand Blocks"),
  ...others("template", "Base Template 2026 | Templates\nTransactional Template | Templates"),
  ...others("automation", "Daily Customer Import | Imports | Scheduled\nNightly Consent Sync | Imports | Scheduled\nWinter Sale Send Prep | Campaigns | Paused\nLoyalty Points Refresh | Loyalty | Scheduled\nLoyalty Tier Refresh | Loyalty | Scheduled\nWeekly Review Export | Exports | Scheduled"),
  ...others("sql_query", "Q_Winter_Audience_Build | Campaigns\nQ_Consent_Dedupe | Consent\nQ_Loyalty_Tier_Update | Loyalty\nQ_Inactive_Customers | Reporting\nQ_Rental_Reminders | Rentals"),
  ...others("journey", "Welcome Journey | Lifecycle | 1:Stopped,2:Stopped,3:Published,4:Draft\nRental Reminder Journey | Lifecycle | 1:Stopped,2:Published\nWinter Sale Journey | Campaigns | 1:Draft\nPost Purchase Journey | Lifecycle | 4:Stopped,5:Paused\nLoyalty Upgrade Journey | Lifecycle | 1:Stopped,2:Stopped"),
];
const isAsset = (k: Kind) => ["email", "content_block", "template"].includes(k);
const names = (kinds: (k: Kind) => boolean) => [...new Set(assets.filter((a) => kinds(a.kind)).map((a) => a.folder!))];
const env: Environment = {
  name: "nordhike-test", now: "2026-12-28T04:00:00-06:00", assets,
  terms: [
    { term: "marketing email consent", meaning: "Email Consent, ConsentStatus eq ACTIVE" },
    { term: "consent refresh", meaning: "automation Nightly Consent Sync" },
    { term: "purchase order", meaning: "Purchase History has one row per order" },
    { term: "customer refresh", meaning: "automation Daily Customer Import" },
  ],
  folders: [
    ...names((k) => k === "data_extension").map((name) => ({ tree: "data_extension" as const, name, id: num("de" + name) })),
    ...names(isAsset).map((name) => ({ tree: "asset" as const, name, id: num("asset" + name) })),
  ],
};

// What the mock Marketing Cloud holds. The model never sees this; it is only used to check final answers.
const n = (seed: string, mod: number) => parseInt(hex(seed).slice(0, 8), 16) % mod;
const pick = <T,>(seed: string, list: T[]) => list[n(seed, list.length)];
const date = (seed: string) => `2026-${String(1 + n(seed, 12)).padStart(2, "0")}-${String(1 + n(seed + "d", 28)).padStart(2, "0")}`;
const PINNED: Record<string, Record<string, string>[]> = {
  DE_CUSTOMER_MASTER: [{ SubscriberKey: "NH-20418" }, { EmailAddress: "sofia.ek@example.net" }],
  DE_PURCHASES: [{ OrderID: "OR-88120" }, { OrderDate: "2026-11-05", Amount: "7200" }, { OrderDate: "2026-10-09T09:00:00", Amount: "1000" }, { OrderDate: "2026-11-30T18:20:00" }],
  DE_RENTALS: [{ BookingID: "RB-3391" }, { EmailAddress: "ola@example.org" }],
  DE_EMAIL_CONSENT: [{ SubscriberKey: "NH-00712", ConsentStatus: "WITHDRAWN" }, { SubscriberKey: "NH-20418", ConsentStatus: "PENDING" }],
  DE_STORES: [{ StoreID: "S042" }], DE_WEB_LEADS: [{ EmailAddress: "kari.lund@example.com" }],
  DE_WINTER_AUD: [{ EmailAddress: "m.berg@example.com" }], DE_EVENT_REG: [{ EmailAddress: "jonas@example.com" }],
};
const rows = Object.fromEntries(des.map((d) => [d.key, Array.from({ length: d.key === "DE_STORES" ? 12 : d.key === "DE_PURCHASES" ? 90 : 60 }, (_, i) => {
  const r: Record<string, string> = {};
  for (const f of d.fields!) {
    const seed = `${d.key}.${f.name}.${i}`;
    r[f.name] = f.primaryKey ? `${f.name.slice(0, 2).toUpperCase()}-${10000 + i}`
      : !f.required && n(seed + "null", 12) === 0 ? "" // the row API returns NULL as an empty string
      : f.name === "SubscriberKey" ? `NH-${10000 + n(seed, 35)}`
      : f.values ? pick(seed, f.values) : f.type === "Boolean" ? pick(seed, ["True", "False"]) : f.type === "Date" ? date(seed) + (f.name === "OrderDate" ? "T18:20:00" : "")
      : f.type === "Number" || f.type === "Decimal" ? String(n(seed, 9000)) : f.type === "EmailAddress" ? `person${n(seed, 9999)}@example.com` : `${f.name} ${i}`;
  }
  if (r.EventName) r.EventCity = r.EventName.split(" ")[0];
  return { ...r, ...PINNED[d.key]?.[i] };
})]));
// Monday 04:00 server time: the 02:00 job ran today, the 05:00 jobs yesterday, the Monday 06:00 job a week ago.
const lastRun = (name: string) => name.startsWith("Weekly") ? "2026-12-21T06" : name.startsWith("Nightly") ? "2026-12-28T02" : name.startsWith("Winter") ? "2026-12-12T05" : "2026-12-27T05";
const detail: Record<string, unknown> = {};
const TARGET: Record<string, string[]> = {
  Q_Winter_Audience_Build: ["Winter Sale Audience", "Overwrite"], Q_Consent_Dedupe: ["Email Consent Clean", "Overwrite"], Q_Loyalty_Tier_Update: ["Loyalty Members", "Update"],
  Q_Inactive_Customers: ["Inactive Customers Report", "Overwrite"], Q_Rental_Reminders: ["Rental Reminder Queue", "Append"],
};
for (const a of assets) {
  if (a.kind === "data_extension") detail[a.id] = { retentionDays: ({ DE_WEB_LEADS: 365, DE_EVENT_REG: 730, DE_RENTALS: 1095 } as any)[a.key] ?? null };
  else if (isAsset(a.kind)) detail[a.id] = { subject: a.kind === "email" ? `${a.name}: subject` : null, preheader: a.kind === "email" ? `${a.name}: preheader` : null, modifiedDate: date(a.id), modifiedBy: pick(a.id, ["Ada Holm", "Nils Friis", "Eva Strand"]) };
  else if (a.kind === "automation") detail[a.id] = { schedule: a.name.startsWith("Weekly") ? "Every Monday 06:00" : a.name.startsWith("Nightly") ? "Every day 02:00" : "Every day 05:00", steps: [`${a.name}: step 1`, `${a.name}: step 2`], run: { id: guid("run" + a.id), status: pick(a.id, ["Complete", "Error"]), start: `${lastRun(a.name)}:00:00`, end: `${lastRun(a.name)}:09:00` } };
  else if (a.kind === "sql_query") detail[a.id] = { sql: `SELECT SubscriberKey FROM [Source of ${a.name}]`, target: TARGET[a.name][0], updateType: TARGET[a.name][1] };
  else detail[a.id] = { steps: ["Entry", `${a.name}: email`, "Exit"] };
}
const subscribers = [
  ["NH-55120", "", "Active"], ["NH-00931", "", "Unsubscribed"], ["NH-20418", "", "Active"], ["NH-00712", "", "Active"],
  ["NH-40001", "anna.dahl@example.com", "Active"], ["NH-40002", "per@example.org", "Unsubscribed"], ["NH-40003", "li@example.net", "Bounced"],
].map(([key, email, status]) => ({ key, email, status }));
writeFileSync(new URL("./test-backend.json", import.meta.url), JSON.stringify({ rows, detail, subscribers }) + "\n");
writeFileSync(new URL("./test-environment.json", import.meta.url), JSON.stringify(env, null, 1) + "\n");
console.log(`${assets.length} assets, ${env.folders.length} folders`);
