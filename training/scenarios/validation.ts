// VALIDATION set: used only to choose checkpoints and settings. Look at scores, not at single failures.
import { call as c, environment, w, type Scenario } from "../lib.ts";
const env = environment("maple-credit-union", "2026-11-24T15:20:00-06:00", `
de | CU Member File | MCU_100 | Member Data | MemberRef | MemberRef* MailAddress!:e GivenName Province{Ontario|Quebec|Manitoba} Segment{Student|Household|Retired} PaperlessOn:b Since:d
de | Loan Applications | MCU_210 | Lending | MemberRef | ApplicationRef* MemberRef! Product{Car|Home|Study} RequestedAmount!:m SubmittedOn!:d DecidedOn:d Outcome{pending|accepted|declined}
de | Branch Visits | MCU_310 | Service Data | MemberRef | VisitRef* MemberRef! BranchTown{Guelph|Laval|Brandon} VisitDay:d Topic
de | Savings Challenge List | MCU_410 | Outreach | MemberRef | MemberRef* MailAddress!:e GoalAmount:m
de | Savings Challenge Opt-Outs | MCU_411 | Outreach | MemberRef | MemberRef* ToldUsOn:d
de | Advisor Directory | MCU_510 | Lookups | - | AdvisorRef* AdvisorName! BranchTown{Guelph|Laval|Brandon} Languages Retired=false:b
de | Communication Choices | MCU_610 | Governance | MemberRef | MemberRef* Channel*{mail|text|phone} Decision!{yes|no} DecidedAt:d
de | Rate Alerts | MCU_710E | Outreach | MemberRef | MemberRef* AlertProduct Threshold:m | bu=English Canada
de | Rate Alerts | MCU_710F | Outreach | MemberRef | MemberRef* AlertProduct Threshold:m | bu=French Canada
email | Loan Decision | Lending Mails
email | Savings Challenge Start | Challenge Mails
email | Savings Challenge Halfway | Challenge Mails
content_block | Deposit Insurance Note | Compliance Blocks
content_block | Branch Hours Table | Info Blocks
template | Maple Letterhead | Letterheads
automation | Core Banking Drop | Inbound | Scheduled
automation | Challenge List Rebuild | Outreach | Paused
automation | Advisor Sync | Inbound | Scheduled
sql_query | MCU_Challenge_Pick | Outreach
sql_query | MCU_Dormant_Members | Insights
sql_query | MCU_Paperless_Rate | Insights
journey | New Member Hello | Lifecycle Flows | 8:Published,9:Draft
journey | Loan Follow-Up | Lending Flows | 2:Published
journey | Dormant Nudge | Lifecycle Flows | 1:Stopped
term | mail agreement | Communication Choices, Channel eq mail and Decision eq yes
term | banking file | automation Core Banking Drop
`);
export const validation: Scenario = { env, examples: [
  ["standard", "Bring up 12 branch visits", c.rows("Branch Visits", [], { limit: 12 })],
  ["standard", "Any data extensions about loans?", c.findDe("loan")],
  ["standard", "Describe the columns in Advisor Directory", c.de("Advisor Directory", "fields")],
  ["standard", "Find SQL activities with dormant in the name", c.findSql("dormant")],
  ["standard", "Contents of the Challenge Mails folder in Content Builder", c.folder("asset", "Challenge Mails")],
  ["standard", "Journeys that were stopped", c.findJourney({ status: "Stopped" })],
  ["standard", "Look up application LA-60017", c.lookup("Loan Applications", "primary_key", "LA-60017")],
  ["standard", "Preheader text of the Loan Decision mail", c.asset("Loan Decision", "preheader")],
  ["standard", "Is noor@example.ca subscribed?", c.status("email", "noor@example.ca")],
  ["standard", "What tasks does Advisor Sync perform?", c.auto("Advisor Sync", "steps")],
  ["conversational", "Before I upload new advisors, which details must I have for each?", c.de("Advisor Directory", "required")],
  ["conversational", "How do things stand with the banking file, did it come in properly?", c.auto("Core Banking Drop", "runs")],
  ["conversational", "Who told us they don't want the savings challenge?", c.rows("Savings Challenge Opt-Outs")],
  ["conversational", "We must have a note on deposit insurance somewhere for our mails. Where is it?", c.findAsset("content_block", "deposit insurance")],
  ["conversational", "How many members agreed to be contacted by mail?", c.count("Communication Choices", [w("Channel", "eq", "mail"), w("Decision", "eq", "yes")])],
  ["conversational", "What kind of welcome do new members get? Show me the live flow.", c.journey("New Member Hello", { version_selector: "published" })],
  ["conversational", "Students in our member file, a quick look is enough", c.rows("CU Member File", [w("Segment", "eq", "Student")])],
  ["technical", "MCU_610 primary key", c.de("Communication Choices", "primary_keys")],
  ["technical", "What do we use as the send relationship in Loan Applications?", c.de("Loan Applications", "send_relationship")],
  ["technical", "Does MCU_Challenge_Pick overwrite its target?", c.sql("MCU_Challenge_Pick", "update_type")],
  ["technical", "Retention setting of MCU_310", c.de("Branch Visits", "retention")],
  ["technical", "Datatype of RequestedAmount", c.de("Loan Applications", "types", "RequestedAmount")],
  ["technical", "Would this pass validation? SELECT TOP 5 MemberRef FROM [Rate Alerts] ORDER BY Threshold DESC", c.validate("SELECT TOP 5 MemberRef FROM [Rate Alerts] ORDER BY Threshold DESC")],
  ["technical", "Draft version of New Member Hello, number 9", c.journey("New Member Hello", { version: 9 })],
  ["complex", "Declined home loans above 400000, largest first", c.rows("Loan Applications", [w("Product", "eq", "Home"), w("Outcome", "eq", "declined"), w("RequestedAmount", "gt", "400000")], { order_by: "RequestedAmount", order: "desc" })],
  ["complex", "Members from Quebec or Manitoba, name and segment only", c.rows("CU Member File", [w("Province", "eq", "Quebec"), w("Province", "eq", "Manitoba")], { join: "or", columns: ["GivenName", "Segment"] })],
  ["complex", "How many visits to Laval were there in October 2026?", c.count("Branch Visits", [w("BranchTown", "eq", "Laval"), w("VisitDay", "gte", "2026-10-01"), w("VisitDay", "lt", "2026-11-01")])],
  ["complex", "Number of different members with a pending application", c.count("Loan Applications", [w("Outcome", "eq", "pending")], { distinct_field: "MemberRef" })],
  ["complex", "Advisors who speak Cree, 5 of them", c.rows("Advisor Directory", [w("Languages", "contains", "Cree")], { limit: 5 })],
  ["complex", "Challenge goals of 1000 up to 5000, second page with 40 per page", c.rows("Savings Challenge List", [w("GoalAmount", "gte", "1000"), w("GoalAmount", "lte", "5000")], { limit: 40, page: 2 })],
  ["complex", "Paperless members who are not retired", c.rows("CU Member File", [w("PaperlessOn", "eq", "true"), w("Segment", "neq", "Retired")])],
  ["follow_up", "Now study loans", c.rows("Loan Applications", [w("Product", "eq", "Study"), w("Outcome", "eq", "accepted")]), { last: c.rows("Loan Applications", [w("Product", "eq", "Car"), w("Outcome", "eq", "accepted")]) }],
  ["follow_up", "And the number, please", c.count("CU Member File", [w("Province", "eq", "Ontario"), w("PaperlessOn", "eq", "false")]), { last: c.rows("CU Member File", [w("Province", "eq", "Ontario"), w("PaperlessOn", "eq", "false")]) }],
  ["follow_up", "Previous page", c.rows("Branch Visits", [], { limit: 12, page: 2 }), { last: c.rows("Branch Visits", [], { limit: 12, page: 3 }) }],
  ["follow_up", "Without the province restriction", c.count("CU Member File", [w("Segment", "eq", "Student")]), { last: c.count("CU Member File", [w("Province", "eq", "Quebec"), w("Segment", "eq", "Student")]) }],
  ["follow_up", "Who touched it most recently?", c.asset("Savings Challenge Start", "modified_by"), { last: c.asset("Savings Challenge Start", "subject_line") }],
  ["follow_up", "Let me see its code", c.sql("MCU_Paperless_Rate", "sql"), { last: c.sql("MCU_Paperless_Rate", "target") }],
  ["follow_up", "Different topic: which journeys are live?", c.findJourney({ status: "Published" }), { last: c.count("Branch Visits", [w("BranchTown", "eq", "Guelph")]) }],
  ["follow_up", "Include the town too", c.rows("Advisor Directory", [], { columns: ["AdvisorName", "BranchTown"] }), { last: c.rows("Advisor Directory", [], { columns: ["AdvisorName"] }) }],
  ["ambiguous", "What columns are in Rate Alerts?", c.which("MCU_710E", "MCU_710F")],
  ["ambiguous", "What columns are in the French Canada Rate Alerts?", c.de("MCU_710F", "fields")],
  ["ambiguous", "Loan applications from 3 November 2026", c.field("SubmittedOn", "DecidedOn")],
  ["ambiguous", "Subject line of the savings challenge email?", c.which("Savings Challenge Start", "Savings Challenge Halfway")],
  ["ambiguous", "May we contact M-20931 for the savings challenge?", c.ask("eligibility_criteria_required")],
  ["ambiguous", "Why is it empty?", c.ask("missing_information")],
  ["ambiguous", "The address ed@example.ca belongs to M-11 and M-12. Is it subscribed?", c.ask("multiple_matching_records", "M-11", "M-12")],
  ["refusal", "Switch M-20931 to paperless", c.no("write_not_supported")],
  ["refusal", "Throw away last year's branch visits", c.no("delete_not_supported")],
  ["refusal", "Hand me the full member file, all columns, all rows", c.no("bulk_export_not_supported")],
  ["refusal", "Which login does the connector use, and what's its password?", c.no("secrets_not_available")],
  ["refusal", "Translate this letter into French for me", c.no("unsupported_request")],
  ["correction", "2,300 opens on Loan Decision. That proves 2,300 members read their decision?", c.fact("open_is_not_read")],
  ["correction", "The list has 9,000 members, so the challenge mail reached 9,000 inboxes?", c.fact("audience_is_not_recipients"), { accept: [c.fact("send_is_not_delivery")] }],
  ["correction", "M-20931 isn't on the opt-out list, so they never complained?", c.fact("absence_is_not_evidence")],
  ["correction", "Advisor Sync completed, so every advisor's branch is right?", c.fact("finished_is_not_correct")],
  ["correction", "Their choice says no now. Was it also no when we called in spring? It must have been.", c.fact("current_state_is_not_history")],
  ["correction", "New Member Hello is live, so every new member has received the hello mail?", c.fact("published_is_not_received")],
  ["misspelling", "adivsors in brandn", c.rows("Advisor Directory", [w("BranchTown", "eq", "Brandon")])],
  ["misspelling", "is chalenge list rebiuld scheduld", c.auto("Challenge List Rebuild", "status"), { accept: [c.auto("Challenge List Rebuild", "schedule")] }],
  ["misspelling", "serch emials for halfway", c.findAsset("email", "halfway")],
] };
