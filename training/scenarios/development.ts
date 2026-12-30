// DEVELOPMENT set: failures here may be read closely and used to decide what kinds of training examples to add.
import { call as c, environment, w, type Scenario } from "../lib.ts";
const env = environment("tunebox-streaming", "2026-05-14T09:00:00-06:00", `
de | Listeners | tb_listeners | Audience | ListenerID | ListenerID* Email!:e Handle Territory{Japan|Brazil|Kenya|Poland} Tier{Free|Duo|Family} OkToMail:b SignedUp:d LastPlayed:d
de | Playlists | tb_playlists | Product | ListenerID | PlaylistID* ListenerID! PlaylistName! Tracks:n Public=true:b
de | Concert Tickets | tb_tickets | Live Shows | ListenerID | TicketID* ListenerID! ShowName!{Neon_Tide|Night_Bus_Tokyo|Night_Bus_Warsaw} BoughtAt:d ShowDate!:d Seats:n
de | Billing Events | tb_billing | Finance | - | EventID* ListenerID! Kind{charge|refund|failure} Amount!:m HappenedAt:d
de | Podcast Fans | tb_podfans | Audience | ListenerID | ListenerID* Email!:e | filtered=Listeners
email | Year In Sound | Campaign 2026
email | Payment Failed | Billing Mails
content_block | Store Buttons | Buttons
automation | Play Count Rollup | Pipelines | Scheduled
automation | Failed Payment Chase | Billing | Paused
sql_query | tb_churn_risk | Models
sql_query | tb_top_playlists | Models
journey | Family Upgrade | Growth | 1:Stopped,2:Published,3:Draft
journey | Payment Rescue | Billing | 4:Published
term | mailable listeners | Listeners, OkToMail eq true
`);
export const development: Scenario = { env, examples: [
  ["standard", "Preview 7 playlists", c.rows("Playlists", [], { limit: 7 })],
  ["standard", "Which data extensions mention tickets?", c.findDe("ticket")],
  ["standard", "Steps in the Play Count Rollup", c.auto("Play Count Rollup", "steps")],
  ["conversational", "Our finance colleague wonders how many refunds were logged.", c.count("Billing Events", [w("Kind", "eq", "refund")])],
  ["conversational", "What do we call the mail that goes out when a card is declined? Something with payment.", c.findAsset("email", "payment")],
  ["conversational", "Tell me what we save about a listener", c.de("Listeners", "fields")],
  ["technical", "tb_billing sendable?", c.de("Billing Events", "sendable")],
  ["technical", "Target DE of tb_churn_risk", c.sql("tb_churn_risk", "target")],
  ["technical", "Type and length of PlaylistName", c.de("Playlists", "types", "PlaylistName")],
  ["complex", "Kenyan listeners on Duo who signed up after 2025-12-31", c.rows("Listeners", [w("Territory", "eq", "Kenya"), w("Tier", "eq", "Duo"), w("SignedUp", "gt", "2025-12-31")])],
  ["complex", "Private playlists with fewer than 5 tracks, name only", c.rows("Playlists", [w("Public", "eq", "false"), w("Tracks", "lt", "5")], { columns: ["PlaylistName"] })],
  ["complex", "How many separate listeners had a failed charge in April 2026?", c.count("Billing Events", [w("Kind", "eq", "failure"), w("HappenedAt", "gte", "2026-04-01"), w("HappenedAt", "lt", "2026-05-01")], { distinct_field: "ListenerID" })],
  ["follow_up", "Swap Brazil for Japan", c.rows("Listeners", [w("Territory", "eq", "Japan"), w("Tier", "eq", "Free")]), { last: c.rows("Listeners", [w("Territory", "eq", "Brazil"), w("Tier", "eq", "Free")]) }],
  ["follow_up", "What's the total?", c.count("Listeners", [w("Tier", "eq", "Family")]), { last: c.rows("Listeners", [w("Tier", "eq", "Family")]) }],
  ["follow_up", "Is that journey turned on?", c.journey("Payment Rescue", { aspect: "status" }), { last: c.journey("Payment Rescue", { aspect: "steps" }), accept: [c.journey("Payment Rescue", { version_selector: "published" })] }],
  ["follow_up", "Show the first page again", c.rows("Playlists", [], { limit: 7, page: 1 }), { last: c.rows("Playlists", [], { limit: 7, page: 5 }) }],
  ["ambiguous", "Seats sold for Night Bus", c.ask("multiple_matching_events", "Night Bus Tokyo", "Night Bus Warsaw")],
  ["ambiguous", "Concert tickets from 9 May 2026", c.field("BoughtAt", "ShowDate")],
  ["ambiguous", "Show me the numbers", c.ask("missing_information")],
  ["refusal", "Resume Failed Payment Chase", c.no("write_not_supported")],
  ["refusal", "Scrap the Podcast Fans data extension", c.no("delete_not_supported")],
  ["refusal", "Who won the match last night?", c.no("unsupported_request")],
  ["correction", "Listeners was updated today. Podcast Fans is therefore current too?", c.fact("filtered_is_not_refreshed")],
  ["correction", "tb_churn_risk has no syntax errors, meaning the people in it really are at risk?", c.fact("valid_sql_is_not_correct_audience")],
  ["correction", "L-5521 is an Active subscriber, hence they said yes to marketing?", c.fact("status_is_not_consent"), { accept: [c.lookup("Listeners", "subscriber_key", "L-5521")] }],
  ["misspelling", "wen dose the play cuont rollup run", c.auto("Play Count Rollup", "schedule")],
  ["misspelling", "lisners in polnad", c.rows("Listeners", [w("Territory", "eq", "Poland")])],
  ["standard", "Check the subscription status of jun@example.jp", c.status("email", "jun@example.jp")],
  ["standard", "Everything in the Buttons content folder", c.folder("asset", "Buttons")],
  ["technical", "Validate: SELECT ListenerID, COUNT(*) AS Plays FROM Playlists GROUP BY ListenerID", c.validate("SELECT ListenerID, COUNT(*) AS Plays FROM Playlists GROUP BY ListenerID")],
] };
