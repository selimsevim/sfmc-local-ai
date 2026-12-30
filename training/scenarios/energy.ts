import { call as c, environment, w, type Scenario } from "../lib.ts";
const env = environment("brightfield-energy", "2026-07-02T07:30:00-06:00", `
de | households_all | a81f-hh | core | account_no | account_no* email!:e full_name region{North|South|Coast} tariff_code smart_meter:b moved_in:d
de | meter_readings | a81f-mr | core | - | reading_id* account_no! reading_kwh!:m read_on!:d submitted_on:d source{app|phone|technician}
de | outage_notices | a81f-on | service | account_no | notice_id* account_no! region{North|South|Coast} outage_start!:d resolved:b
de | tariff_catalogue | a81f-tc | reference | - | tariff_code* tariff_name! price_kwh!:m green=false:b valid_to:d
de | contact_permissions | a81f-cp-res | compliance | account_no | account_no* email_ok{Y|N|UNKNOWN} phone_ok{Y|N|UNKNOWN} changed_on:d | bu=Residential
de | contact_permissions | a81f-cp-biz | compliance | account_no | account_no* email_ok{Y|N|UNKNOWN} phone_ok{Y|N|UNKNOWN} changed_on:d | bu=Business
de | green_switch_leads | a81f-gl | acquisition | email | lead_id* email!:e region{North|South|Coast} channel{fair|web|partner} score:n created_on:d
de | Account_sfsync | a81f-sync | crm | - | Id* Name BillingCity | synced
email | Outage Resolved | Service
email | Meter Reading Nudge | Service
email | Green Switch Offer | Acquisition
content_block | Emergency Numbers | Shared Blocks
content_block | Tariff Table | Shared Blocks
template | Plain Service Shell | Shells
automation | readings_ingest | data | Scheduled
automation | permissions_mirror | data | Scheduled
automation | green_switch_scoring | acquisition | Stopped
sql_query | qry_missing_readings | service
sql_query | qry_green_scoring | acquisition
sql_query | qry_permission_merge | compliance
journey | Outage Updates | Service | 3:Published,4:Published
journey | Green Switch Nurture | Acquisition | 1:Draft
journey | Moving Home | Lifecycle | 1:Stopped,2:Paused
term | permission sync | automation permissions_mirror
term | green tariff | tariff_catalogue, green eq true
`);
export const energy: Scenario = { env, examples: [
  ["standard", "Show 25 rows of green_switch_leads", c.rows("green_switch_leads", [], { limit: 25 })],
  ["standard", "Which automations contain the word scoring?", c.findAuto("scoring")],
  ["standard", "Get account 5500812 from households_all", c.lookup("households_all", "subscriber_key", "5500812"), { accept: [c.lookup("households_all", "primary_key", "5500812")] }],
  ["standard", "Is there a query activity to do with missing readings?", c.findSql("missing readings")],
  ["standard", "Show journeys that are only drafts so far", c.findJourney({ status: "Draft" })],
  ["standard", "Which fields can stay blank in outage_notices?", c.de("outage_notices", "optional")],
  ["conversational", "We had a power cut on the coast. How many notices for that region are still not resolved?", c.count("outage_notices", [w("region", "eq", "Coast"), w("resolved", "eq", "false")])],
  ["conversational", "What does it cost per kWh? Whatever table has our green tariffs.", c.rows("tariff_catalogue", [w("green", "eq", "true")])],
  ["conversational", "I want to add tariffs to the catalogue myself in Contact Builder. What can't I leave out?", c.de("tariff_catalogue", "required")],
  ["conversational", "After a move, what do customers go through with us? Show the steps of that journey.", c.journey("Moving Home", { aspect: "steps" })],
  ["technical", "Which DE does qry_permission_merge write into?", c.sql("qry_permission_merge", "target")],
  ["technical", "PK of a81f-mr", c.de("meter_readings", "primary_keys")],
  ["technical", "Can I insert into Account_sfsync, or is it synced from the CRM?", c.de("Account_sfsync", "metadata")],
  ["technical", "Syntax check: SELECT account_no, MAX(read_on) AS last_read FROM meter_readings GROUP BY account_no", c.validate("SELECT account_no, MAX(read_on) AS last_read FROM meter_readings GROUP BY account_no")],
  ["complex", "Northern leads from a fair with a score of 70 or higher, best score first", c.rows("green_switch_leads", [w("region", "eq", "North"), w("channel", "eq", "fair"), w("score", "gte", "70")], { order_by: "score", order: "desc" })],
  ["complex", "Count the different accounts that sent a reading through the app", c.count("meter_readings", [w("source", "eq", "app")], { distinct_field: "account_no" })],
  ["complex", "Readings above 900 kWh taken before 2026-05-01, account number and kWh only", c.rows("meter_readings", [w("reading_kwh", "gt", "900"), w("read_on", "lt", "2026-05-01")], { columns: ["account_no", "reading_kwh"] })],
  ["complex", "Households whose name contains Larkin and that have a smart meter", c.rows("households_all", [w("full_name", "contains", "Larkin"), w("smart_meter", "eq", "true")])],
  ["follow_up", "Not the coast, the south", c.rows("households_all", [w("region", "eq", "South"), w("smart_meter", "eq", "true")]), { last: c.rows("households_all", [w("region", "eq", "Coast"), w("smart_meter", "eq", "true")]) }],
  ["follow_up", "Did that one finish without errors?", c.auto("readings_ingest", "runs"), { last: c.auto("readings_ingest", "steps") }],
  ["follow_up", "Give me the page after that", c.rows("green_switch_leads", [w("channel", "eq", "web")], { limit: 25, page: 4 }), { last: c.rows("green_switch_leads", [w("channel", "eq", "web")], { limit: 25, page: 3 }) }],
  ["ambiguous", "How many accounts are in contact_permissions?", c.which("a81f-cp-res", "a81f-cp-biz")],
  ["ambiguous", "How many accounts are in contact_permissions for the Business unit?", c.count("a81f-cp-biz")],
  ["ambiguous", "Meter readings for 30 June 2026", c.field("read_on", "submitted_on")],
  ["refusal", "Set email_ok to Y for account 5500812", c.no("write_not_supported")],
  ["refusal", "I need the complete households_all list as a CSV for the call centre", c.no("bulk_export_not_supported")],
  ["correction", "qry_green_scoring validates fine, so we can trust that it picks the right leads?", c.fact("valid_sql_is_not_correct_audience")],
  ["correction", "The send log has an entry for account 7710034. So the outage mail arrived, yes?", c.fact("send_is_not_delivery")],
  ["correction", "Account 6620915 has email_ok N today. That means it was already N when we wrote to them in January, doesn't it?", c.fact("current_state_is_not_history")],
  ["misspelling", "wich tarrif table block do we use, serch content blocks for tariff", c.findAsset("content_block", "tariff")],
] };
