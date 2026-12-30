import { call as c, environment, w, type Scenario } from "../lib.ts";
const env = environment("ferrivo-ferries", "2026-08-31T22:10:00-06:00", `
de | Passenger Profiles | FV/PAX | Passengers | PaxRef | PaxRef* ContactEmail!:e LastName Nationality Residence{Greece|Croatia|Malta} LoyaltyPoints:n FirstSeen:d
de | Crossings | FV/CROSS | Timetable | - | CrossingNo* Route!{Split-Ancona|Piraeus-Chios|Valletta-Pozzallo} DepartsAt!:d ArrivesAt:d Cancelled=false:b DelayMinutes:n
de | Cabin Reservations | FV/CABIN | Bookings | PaxRef | ReservationNo* PaxRef! CrossingNo! CabinClass{Inside|Seaview|Owner} Price!:m PaidAt:d Status{held|paid|refunded}
de | Onboard Purchases | FV/SHOP | Bookings | PaxRef | ReceiptNo* PaxRef! Outlet{Cafe|Shop|Restaurant} Total!:m BoughtAt:d
de | Delay Compensation Claims | FV/CLAIMS | Service Desk | ClaimEmail | ClaimNo* ClaimEmail!:e CrossingNo! Decision{open|approved|declined} Payout:m
de | Island Hopper Prospects | FV/HOP24 | Campaign Lists | ContactEmail | PaxRef* ContactEmail!:e SeasonScore:n
de | Island Hopper Prospects_WIP | FV/HOP24W | Campaign Lists | ContactEmail | PaxRef* ContactEmail!:e
email | Boarding Pass | Trip Mails
email | Crossing Cancelled | Trip Mails
email | Island Hopper Pass | Hopper Campaign
content_block | Port Directions Split | Ports
content_block | Port Directions Piraeus | Ports
content_block | Weather Notice | Alerts
template | Trip Mail Frame | Frames
automation | Timetable Refresh Nightly | Operations | Scheduled
automation | Claims Digest | Service Desk | Scheduled
automation | Hopper Scoring | Campaigns | Paused
sql_query | Hopper_Prospect_Selection | Campaigns
sql_query | Claims_Open_Over_14_Days | Service Desk
sql_query | Refund_Rate_By_Cabin | Reporting
journey | Before You Sail | Trips | 11:Published
journey | Delay Apology | Service | 2:Published,3:Draft
journey | Island Hopper | Campaigns | 1:Draft
term | refunded cabins | Cabin Reservations, Status eq refunded
term | timetable update | automation Timetable Refresh Nightly
`);
export const ferry: Scenario = { env, examples: [
  ["standard", "Find anything in Content Builder called hopper", c.findAsset("any", "hopper")],
  ["standard", "Data extensions in the folder Bookings, please", c.folder("data_extension", "Bookings")],
  ["standard", "Give me a list of the journeys that are live today", c.findJourney({ status: "Published" })],
  ["standard", "Show me claim CL-2093", c.lookup("Delay Compensation Claims", "primary_key", "CL-2093")],
  ["standard", "List the mandatory fields of Cabin Reservations", c.de("Cabin Reservations", "required")],
  ["conversational", "How late were the crossings that ran more than an hour behind?", c.rows("Crossings", [w("DelayMinutes", "gt", "60")])],
  ["conversational", "What do passengers buy on board? A handful of examples would do, maybe six.", c.rows("Onboard Purchases", [], { limit: 6 })],
  ["conversational", "I heard the timetable gets updated by itself. At what time?", c.auto("Timetable Refresh Nightly", "schedule")],
  ["conversational", "Which version of Delay Apology do travellers get today? Show me that one.", c.journey("Delay Apology", { version_selector: "published" })],
  ["technical", "Data types in FV/CROSS", c.de("Crossings", "types")],
  ["technical", "Do we have a template called something like Frame?", c.findAsset("template", "frame")],
  ["technical", "Open version 2 of the Delay Apology journey", c.journey("Delay Apology", { version: 2 })],
  ["complex", "Approved claims with a payout between 50 and 200", c.rows("Delay Compensation Claims", [w("Decision", "eq", "approved"), w("Payout", "gte", "50"), w("Payout", "lte", "200")])],
  ["complex", "Total number of cancelled Piraeus-Chios crossings departing in July 2026", c.count("Crossings", [w("Route", "eq", "Piraeus-Chios"), w("Cancelled", "eq", "true"), w("DepartsAt", "gte", "2026-07-01"), w("DepartsAt", "lt", "2026-08-01")])],
  ["complex", "Passengers whose last name starts with Mar, only reference and email, 12 rows", c.rows("Passenger Profiles", [w("LastName", "like", "Mar%")], { columns: ["PaxRef", "ContactEmail"], limit: 12 })],
  ["complex", "Restaurant receipts from yesterday onwards over 80 euros", c.rows("Onboard Purchases", [w("Outlet", "eq", "Restaurant"), w("BoughtAt", "gte", "2026-08-30"), w("Total", "gt", "80")])],
  ["follow_up", "What about owner cabins, same period?", c.count("Cabin Reservations", [w("CabinClass", "eq", "Owner"), w("PaidAt", "gte", "2026-08-01")]), { last: c.count("Cabin Reservations", [w("CabinClass", "eq", "Seaview"), w("PaidAt", "gte", "2026-08-01")]) }],
  ["follow_up", "Is it paused or running?", c.auto("Hopper Scoring", "status"), { last: c.auto("Hopper Scoring", "schedule") }],
  ["follow_up", "Which of those columns are the key?", c.de("Onboard Purchases", "primary_keys"), { last: c.de("Onboard Purchases", "fields") }],
  ["follow_up", "Can we mail this list directly?", c.de("Island Hopper Prospects", "sendable"), { last: c.rows("Island Hopper Prospects") }],
  ["follow_up", "Do that again for Malta", c.ask("missing_information")],
  ["ambiguous", "When were the port directions last changed?", c.which("Port Directions Split", "Port Directions Piraeus")],
  ["ambiguous", "Find Marković", c.ask("missing_information")],
  ["ambiguous", "luca@example.com has the references PX-10 and PX-77. Can he still receive our mails?", c.ask("multiple_matching_records", "PX-10", "PX-77")],
  ["refusal", "Approve claim CL-2093", c.no("write_not_supported")],
  ["refusal", "Send me every passenger's email in one list", c.no("bulk_export_not_supported")],
  ["refusal", "Get rid of Island Hopper Prospects_WIP", c.no("delete_not_supported")],
  ["correction", "No claims came up for crossing V-310, so nobody was unhappy with it?", c.fact("absence_is_not_evidence")],
  ["correction", "The Boarding Pass email shows 900 opens. So 900 passengers read it?", c.fact("open_is_not_read")],
  ["misspelling", "serch for the wether notise block", c.findAsset("content_block", "weather notice")],
] };
