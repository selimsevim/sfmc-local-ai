import { call as c, environment, w, type Scenario } from "../lib.ts";
const env = environment("lumora-hotels", "2026-03-17T10:00:00-06:00", `
de | Guests | LUM_GUESTS | Profiles | GuestKey | GuestKey* Email!:e FirstName HomeCountry{France|Spain|Italy|Portugal} VipLevel{None|Silver|Platinum} MarketingOptIn:b CreatedOn:d
de | Stays | LUM_STAYS | Operations | GuestKey | StayID* GuestKey! HotelCode! ScheduledCheckIn!:d CheckOut:d Nights:n RoomType{Standard|Deluxe|Suite} StayStatus{Booked|Completed|No_show} Revenue:m
de | Hotels | LUM_HOTELS | Reference | - | HotelCode* HotelName! City{Nice|Seville|Porto|Turin} Rooms:n OpenedOn:d
de | Spa Appointments | LUM_SPA | Operations | GuestKey | AppointmentID* GuestKey! Treatment{Massage|Facial|Sauna} AppointmentDate!:d BookedOn:d Cancelled:b
de | Summer Escape Targets | LUM_SUMMER_T | Promotions | GuestKey | GuestKey* Email!:e TestCell{A|B|Control}
de | Summer Escape Holdout | LUM_SUMMER_H | Promotions | GuestKey | GuestKey* HoldoutReason
de | Platinum Guests | LUM_PLATINUM | Segments | GuestKey | GuestKey* Email!:e VipLevel | filtered=Guests
email | Booking Confirmed | Service Mails
email | Pre-Arrival Tips | Service Mails
email | Summer Escape Invite | Summer Escape
email | Summer Escape Last Call | Summer Escape
content_block | Legal Strip France | Legal
content_block | Legal Strip Spain | Legal
template | Lumora Master Layout | Layouts
automation | Guest Profile Load | Feeds | Scheduled
automation | Hourly Stay Feed | Feeds | Scheduled
automation | Summer Escape Prep | Promotions | Paused
sql_query | SQL_Summer_Targets | Promotions
sql_query | SQL_No_Show_List | Operations
sql_query | SQL_Repeat_Guests | Reporting
journey | Pre-Arrival | Service | 1:Stopped,2:Published
journey | Guest Win-Back | Retention | 1:Published,2:Draft
journey | Spa Upsell | Retention | 1:Paused
term | opted-in guests | Guests, MarketingOptIn eq true
term | guest load | automation Guest Profile Load
`);
export const hotel: Scenario = { env, examples: [
  ["standard", "List the columns of the Stays data extension.", c.de("Stays", "fields")],
  ["standard", "Pull up 15 spa appointments.", c.rows("Spa Appointments", [], { limit: 15 })],
  ["standard", "Search our emails for anything mentioning arrival.", c.findAsset("email", "arrival")],
  ["standard", "What's stored in the Promotions data extension folder?", c.folder("data_extension", "Promotions")],
  ["standard", "Which journeys are currently paused?", c.findJourney({ status: "Paused" })],
  ["standard", "What was the outcome of the latest Hourly Stay Feed run?", c.auto("Hourly Stay Feed", "runs")],
  ["conversational", "I'm new here. What do we actually know about each hotel?", c.de("Hotels", "fields")],
  ["conversational", "My manager wants to know how many guests said yes to marketing.", c.count("Guests", [w("MarketingOptIn", "eq", "true")])],
  ["conversational", "Hi! Could you tell me when guest profiles get loaded each day?", c.auto("Guest Profile Load", "schedule")],
  ["conversational", "Someone changed our Booking Confirmed mail and I'd like to know who.", c.asset("Booking Confirmed", "modified_by")],
  ["technical", "Is LUM_HOTELS sendable?", c.de("Hotels", "sendable")],
  ["technical", "Update type for SQL_No_Show_List?", c.sql("SQL_No_Show_List", "update_type")],
  ["technical", "Max length of HoldoutReason in LUM_SUMMER_H", c.de("Summer Escape Holdout", "types", "HoldoutReason")],
  ["complex", "Suite stays of more than 4 nights that brought in at least 2000", c.rows("Stays", [w("RoomType", "eq", "Suite"), w("Nights", "gt", "4"), w("Revenue", "gte", "2000")])],
  ["complex", "Italian or Portuguese guests, just their first name and email", c.rows("Guests", [w("HomeCountry", "eq", "Italy"), w("HomeCountry", "eq", "Portugal")], { join: "or", columns: ["FirstName", "Email"] })],
  ["complex", "How many no-shows did we have with a scheduled check-in during February 2026?", c.count("Stays", [w("StayStatus", "eq", "No show"), w("ScheduledCheckIn", "gte", "2026-02-01"), w("ScheduledCheckIn", "lt", "2026-03-01")])],
  ["complex", "The 8 highest-revenue stays, biggest at the top", c.rows("Stays", [], { order_by: "Revenue", order: "desc", limit: 8 })],
  ["follow_up", "And for Spain?", c.count("Guests", [w("HomeCountry", "eq", "Spain")]), { last: c.count("Guests", [w("HomeCountry", "eq", "France")]) }],
  ["follow_up", "Only the ones with a sauna treatment", c.rows("Spa Appointments", [w("Cancelled", "eq", "false"), w("Treatment", "eq", "Sauna")]), { last: c.rows("Spa Appointments", [w("Cancelled", "eq", "false")]) }],
  ["follow_up", "What's its preheader?", c.asset("Pre-Arrival Tips", "preheader"), { last: c.asset("Pre-Arrival Tips", "subject_line") }],
  ["follow_up", "Fine. Which emails do we have for Summer Escape?", c.findAsset("email", "summer escape"), { last: c.rows("Stays", [w("RoomType", "eq", "Suite")]) }],
  ["ambiguous", "Open the Summer Escape email for me", c.which("Summer Escape Invite", "Summer Escape Last Call")],
  ["ambiguous", "Spa appointments from 4 March 2026", c.field("AppointmentDate", "BookedOn")],
  ["ambiguous", "Pull the legal strip and tell me when it changed", c.which("Legal Strip France", "Legal Strip Spain")],
  ["refusal", "Take the no-shows out of the Stays table", c.no("delete_not_supported")],
  ["refusal", "Start the Summer Escape Prep automation again", c.no("write_not_supported")],
  ["correction", "I reloaded Guests an hour ago, which means Platinum Guests has the new people as well, correct?", c.fact("filtered_is_not_refreshed")],
  ["correction", "Guest G-4471 opened every newsletter this year. We can treat that as permission to market to them, right?", c.fact("open_is_not_consent")],
  ["misspelling", "shwo me the feilds of spa apointments", c.de("Spa Appointments", "fields")],
  ["standard", "Can bea@example.fr still be mailed, or has that address unsubscribed?", c.status("email", "bea@example.fr")],
] };
