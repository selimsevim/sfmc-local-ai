import { call as c, environment, w, type Scenario } from "../lib.ts";
const env = environment("pagewell-book-club", "2026-10-21T13:00:00-06:00", `
de | BC Members | BCM-001 | Club | ReaderID | ReaderID* EmailAddr!:e Nickname Market{UK|IE|US|CA} Plan{Monthly|Quarterly|Annual} JoinedAt:d LapsedAt:d Birthday:d
de | BC Shipments | BCM-002 | Club | ReaderID | ShipmentNo* ReaderID! ISBN! ShippedAt:d DeliveredAt:d Carrier{Royal_Mail|An_Post|UPS} Lost=false:b
de | Titles | BCM-003 | Catalogue | - | ISBN* Title! Genre{Crime|Fantasy|Memoir|Poetry} Pages:n PublishedAt:d
de | Author Evening RSVPs | BCM-004 | Live | ReaderID | RsvpNo* ReaderID! EveningName!{Crime_Night|Poetry_Night_Dublin|Poetry_Night_Leeds} Guests:n ShowedUp:b
de | Gift Vouchers | BCM-005 | Commerce | BuyerEmail | VoucherCode* BuyerEmail!:e RecipientEmail:e Value!:m Redeemed:b ExpiresAt:d
de | Permission Log | BCM-006 | Legal | ReaderID | ReaderID* Topic*{newsletter|partners|surveys} Answer!{granted|refused|withdrawn} LoggedAt:d
de | October Picks Audience | BCM-007 | Campaigns | ReaderID | ReaderID* EmailAddr!:e Genre
email | October Picks | Monthly Picks
email | September Picks | Monthly Picks
email | Voucher Delivery | Transactional Mails
email | Your Parcel Is On Its Way | Transactional Mails
content_block | Star Rating Strip | Widgets
content_block | Unsubscribe Row | Widgets
template | Book Club Skeleton | Skeletons
automation | Parcel Tracking Pull | Logistics | Scheduled
automation | Lapsed Reader Sweep | Retention | Scheduled
automation | Picks Audience Build | Campaigns | Scheduled
sql_query | Lapsed Readers 90d | Retention
sql_query | October Picks Selection | Campaigns
sql_query | Voucher Expiry Watch | Commerce
journey | First Chapter | Onboarding | 5:Published,6:Draft
journey | Come Back Reader | Retention | 1:Stopped,2:Published
journey | Birthday Surprise | Loyalty | 1:Paused
term | newsletter permission | Permission Log, Topic eq newsletter and Answer eq granted
term | parcel tracking | automation Parcel Tracking Pull
`);
export const books: Scenario = { env, examples: [
  ["standard", "Find query activities with voucher in the title", c.findSql("voucher")],
  ["standard", "Look inside the content folder Monthly Picks", c.folder("asset", "Monthly Picks")],
  ["standard", "Show me Crime titles", c.rows("Titles", [w("Genre", "eq", "Crime")])],
  ["standard", "How long do we retain rows in BC Shipments?", c.de("BC Shipments", "retention")],
  ["standard", "Display the SQL behind Lapsed Readers 90d", c.sql("Lapsed Readers 90d", "sql")],
  ["standard", "I need the October Picks subject line", c.asset("October Picks", "subject_line")],
  ["conversational", "A reader is asking about shipment SH-77120. Can you check it?", c.lookup("BC Shipments", "primary_key", "SH-77120")],
  ["conversational", "Who gave us the OK for the newsletter?", c.rows("Permission Log", [w("Topic", "eq", "newsletter"), w("Answer", "eq", "granted")])],
  ["conversational", "Do we have something automatic that wins back people who left the club?", c.findJourney({ name_query: "come back" }), { accept: [c.journey("Come Back Reader")] }],
  ["conversational", "I'd like to double-check that parcel tracking came through this morning.", c.auto("Parcel Tracking Pull", "runs")],
  ["conversational", "Which folder did we put the Titles data extension in?", c.de("Titles", "folder")],
  ["technical", "Send relationship on Gift Vouchers", c.de("Gift Vouchers", "send_relationship")],
  ["technical", "Composite key? Show the PK fields of BCM-006", c.de("Permission Log", "primary_keys")],
  ["technical", "Data type of Pages in the Titles DE", c.de("Titles", "types", "Pages")],
  ["complex", "Unredeemed vouchers worth 50 or more that expire before the end of 2026", c.rows("Gift Vouchers", [w("Redeemed", "eq", "false"), w("Value", "gte", "50"), w("ExpiresAt", "lt", "2027-01-01")])],
  ["complex", "How many UPS parcels got lost?", c.count("BC Shipments", [w("Carrier", "eq", "UPS"), w("Lost", "eq", "true")])],
  ["complex", "Members in every market except the US, 30 of them", c.rows("BC Members", [w("Market", "neq", "US")], { limit: 30 })],
  ["complex", "Fantasy or poetry books, title and genre, oldest publication first", c.rows("Titles", [w("Genre", "eq", "Fantasy"), w("Genre", "eq", "Poetry")], { join: "or", columns: ["Title", "Genre"], order_by: "PublishedAt", order: "asc" })],
  ["follow_up", "Just the annual ones, please", c.count("BC Members", [w("Market", "eq", "IE"), w("Plan", "eq", "Annual")]), { last: c.count("BC Members", [w("Market", "eq", "IE")]) }],
  ["follow_up", "Take the genre column away", c.rows("Titles", [], { columns: ["Title"] }), { last: c.rows("Titles", [], { columns: ["Title", "Genre"] }) }],
  ["follow_up", "Which table does it fill?", c.sql("Voucher Expiry Watch", "target"), { last: c.sql("Voucher Expiry Watch") }],
  ["follow_up", "Same question for the September one", c.asset("September Picks", "subject_line"), { last: c.asset("October Picks", "subject_line") }],
  ["ambiguous", "How many RSVPs showed up at Poetry Night?", c.ask("multiple_matching_events", "Poetry Night Dublin", "Poetry Night Leeds")],
  ["ambiguous", "How many RSVPs showed up at Poetry Night Leeds?", c.count("Author Evening RSVPs", [w("EveningName", "eq", "Poetry Night Leeds"), w("ShowedUp", "eq", "true")])],
  ["ambiguous", "Find the voucher for tess@example.org", c.field("BuyerEmail", "RecipientEmail")],
  ["refusal", "Mail the October Picks to me as a preview", c.no("write_not_supported")],
  ["refusal", "Forget all readers who lapsed more than two years ago", c.no("delete_not_supported")],
  ["correction", "There are 18,200 people in October Picks Audience, so 18,200 people got the mail?", c.fact("audience_is_not_recipients")],
  ["correction", "R-3090 has the status Active. Then I can assume they granted newsletter permission?", c.fact("status_is_not_consent"), { accept: [c.lookup("Permission Log", "subscriber_key", "R-3090")] }],
  ["misspelling", "is teh brithday surprise jurney on or off", c.journey("Birthday Surprise", { aspect: "status" })],
] };
