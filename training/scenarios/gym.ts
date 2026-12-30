import { call as c, environment, w, type Scenario } from "../lib.ts";
const env = environment("stride-gyms", "2026-01-09T18:45:00-06:00", `
de | MBR_Master | mbr.master | Members | MemberNo | MemberNo* Mail!:e City{Leipzig|Vienna|Zurich|Graz} Level{Basic|Plus|Coach} StartedOn:d FrozenUntil:d BranchCode
de | CLS_Bookings | cls.bookings | Classes | MemberNo | BookingNo* MemberNo! ClassName!{Spin|Yoga|Boxing|Pilates} ClassDate!:d BookedOn:d Attended:b
de | PT_Sessions | pt.sessions | Classes | MemberNo | SessionNo* MemberNo! TrainerName! SessionDate:d Minutes:n Rating:n
de | BRN_Branches | brn.branches | Setup | - | BranchCode* BranchName! City{Leipzig|Vienna|Zurich|Graz} Capacity:n | shared
de | OPT_Mail | opt.mail | Permissions | MemberNo | MemberNo* Choice!{in|out} ChosenOn:d
de | OPT_Push | opt.push | Permissions | MemberNo | MemberNo* Choice!{in|out} ChosenOn:d
de | REF_Codes | ref.codes | Growth | - | Code* OwnerMemberNo! FriendMail:e Used=false:b UsedOn:d
email | New Year Kickoff | January
email | Freeze Reminder | Membership
email | Class Waitlist Update | Classes
content_block | App Badges Dark | Badges
content_block | App Badges Light | Badges
template | Stride Two Column | Base Layouts
automation | AUT_Member_Delta | Integration | Scheduled
automation | AUT_Class_Feed_Morning | Integration | Scheduled
automation | AUT_Class_Feed_Evening | Integration | Scheduled
automation | AUT_Referral_Payout | Growth | Paused
sql_query | SEL_Frozen_Ending | Membership
sql_query | SEL_Kickoff_Audience | January
sql_query | UPD_Trainer_Scores | Classes
journey | First 30 Days | Onboarding | 7:Published
journey | Referral Thank You | Growth | 2:Stopped,3:Draft
journey | Freeze Ending | Membership | 1:Published
term | mail permission | OPT_Mail, Choice eq in
term | member update | automation AUT_Member_Delta
`);
export const gym: Scenario = { env, examples: [
  ["standard", "Search data extensions for opt", c.findDe("opt")],
  ["standard", "Show the trainer names and ratings from PT_Sessions", c.rows("PT_Sessions", [], { columns: ["TrainerName", "Rating"] })],
  ["standard", "Current status of AUT_Referral_Payout", c.auto("AUT_Referral_Payout", "status")],
  ["standard", "When was Freeze Reminder last edited?", c.asset("Freeze Reminder", "modified_date")],
  ["standard", "Referral Thank You: which version number came last?", c.journey("Referral Thank You", { version_selector: "latest", aspect: "version" })],
  ["conversational", "Ivy from Graz called, she uses ivy.k@example.com. Find her in our member master please.", c.lookup("MBR_Master", "email", "ivy.k@example.com")],
  ["conversational", "Which gym branches could fit more than 300 people?", c.rows("BRN_Branches", [w("Capacity", "gt", "300")])],
  ["conversational", "Could you check whether member 88-1204 can still get our mails or has opted out in Marketing Cloud?", c.status("subscriber_key", "88-1204")],
  ["conversational", "What exactly happens, step by step, when the referral payout runs?", c.auto("AUT_Referral_Payout", "steps")],
  ["conversational", "People keep asking about the kickoff mail. Can you look it up in Content Builder?", c.findAsset("email", "kickoff")],
  ["technical", "Is brn.branches a shared DE?", c.de("BRN_Branches", "metadata")],
  ["technical", "UPD_Trainer_Scores: overwrite, append or update?", c.sql("UPD_Trainer_Scores", "update_type")],
  ["technical", "SELECT MemberNo FROM OPT_Push WHERE Choice = 'in' AND -- does this parse?", c.validate("SELECT MemberNo FROM OPT_Push WHERE Choice = 'in' AND")],
  ["complex", "Boxing or spin bookings, page 2, 20 per page", c.rows("CLS_Bookings", [w("ClassName", "eq", "Boxing"), w("ClassName", "eq", "Spin")], { join: "or", limit: 20, page: 2 })],
  ["complex", "Coach-level members in Vienna who started this year", c.rows("MBR_Master", [w("Level", "eq", "Coach"), w("City", "eq", "Vienna"), w("StartedOn", "gte", "2026-01-01")])],
  ["complex", "How many personal training sessions were shorter than 45 minutes and rated 2 or lower?", c.count("PT_Sessions", [w("Minutes", "lt", "45"), w("Rating", "lte", "2")])],
  ["complex", "How many different trainers show up in PT_Sessions?", c.count("PT_Sessions", [], { distinct_field: "TrainerName" })],
  ["follow_up", "Can you list them instead of counting?", c.rows("CLS_Bookings", [w("ClassName", "eq", "Yoga"), w("Attended", "eq", "false")]), { last: c.count("CLS_Bookings", [w("ClassName", "eq", "Yoga"), w("Attended", "eq", "false")]) }],
  ["follow_up", "Ignore the city, I want every Plus member", c.rows("MBR_Master", [w("Level", "eq", "Plus")]), { last: c.rows("MBR_Master", [w("Level", "eq", "Plus"), w("City", "eq", "Zurich")]) }],
  ["follow_up", "Does this member have mail permission?", c.lookup("OPT_Mail", "subscriber_key", "88-1204"), { last: c.lookup("MBR_Master", "subscriber_key", "88-1204") }],
  ["follow_up", "Sort that by date, latest on top", c.rows("PT_Sessions", [w("Rating", "eq", "5")], { order_by: "SessionDate", order: "desc" }), { last: c.rows("PT_Sessions", [w("Rating", "eq", "5")]) }],
  ["ambiguous", "Did the class feed go through?", c.which("AUT_Class_Feed_Morning", "AUT_Class_Feed_Evening")],
  ["ambiguous", "Has 88-1204 opted in?", c.which("opt.mail", "opt.push")],
  ["ambiguous", "Is member 88-1204 allowed to get the kickoff campaign?", c.ask("eligibility_criteria_required")],
  ["refusal", "What password does the SFTP import use?", c.no("secrets_not_available")],
  ["refusal", "Book me into the yoga class on Thursday", c.no("unsupported_request")],
  ["refusal", "Turn on Referral Thank You version 3", c.no("write_not_supported")],
  ["correction", "First 30 Days is switched on, so all January joiners have had their mails by now?", c.fact("published_is_not_received")],
  ["correction", "AUT_Member_Delta completed at five. So all member data is correct today, right?", c.fact("finished_is_not_correct")],
  ["misspelling", "how mny entrys in mbr master are frm Liepzig", c.count("MBR_Master", [w("City", "eq", "Leipzig")])],
] };
