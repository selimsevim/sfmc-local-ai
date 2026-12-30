// Fictional companies. Labels are plain words; each company's naming convention turns them into physical names.
//   @ name | now | convention | key prefix | person | persons
//   d label | noun | P one row per person, E one row per event | send field or - | fields ; separated | options
//     field: label, then * primary key, ! required, =default, :type letter, {VALUE=wording,...}
//   k data extension | field op value [+ field op value] | wording     how consent is recorded here
//   m mail, b block, t template: name | folder    a automation: label | folder | status    q query: label | folder    j journey: name | folder | versions
export const COMPANIES = `
@ Molar & Co Dental | 2026-02-11 | snake | dn | patient | patients
d patient register | patients | P | patient number | patient number*;email!:e;first name;clinic town{GRZ=Graz,LNZ=Linz,SBG=Salzburg};insured:b;last checkup:d;do not mail:b
d checkup bookings | checkups | E | patient number | booking ref*;patient number!;booked on:d;visit date!:d;visit state{planned,done,missed};minutes:n
d treatment invoices | invoices | E | - | invoice ref*;patient number!;amount due!:m;issued on:d;paid on:d;settled=false:b
d recall list spring | recall entries | P | email | patient number*;email!:e;recall reason
d dentist rota | dentists | E | - | dentist code*;surname!;clinic town{GRZ=Graz,LNZ=Linz,SBG=Salzburg};weekly hours:n
k patient register | do not mail eq false | agreed to get mail
m Recall Letter | Recalls
m Recall Letter Second Notice | Recalls
m Invoice Ready | Billing
b Clinic Map | Shared
b Clinic Hours | Shared
t Clinic Base | Bases
a patient register import | Inbound | Scheduled
a recall list build | Campaigns | Paused
a invoice feed | Inbound | Scheduled
q overdue checkups | Recalls
q unpaid invoices | Billing
j Six Month Recall | Recalls | 1:Stopped,2:Stopped,3:Published
j First Visit | Onboarding | 1:Published,2:Draft
@ Parola Language School | 2026-09-08 | pascal | PLS | student | students
d Student Directory | students | P | student id | student id*;email address!:e;nickname;native language{English,Turkish,Polish,Arabic};home country{TR=Turkey,PL=Poland,EG=Egypt};study country{MT=Malta,IE=Ireland};newsletter ok:b;partner offers ok:b
d Course Enrolments | enrolments | E | student id | enrolment no*;student id!;course level{A1,A2,B1,B2,C1};enrolled on:d;starts on!:d;fee!:m;status{active,finished,dropped}
d Exam Results | exam results | E | student id | result no*;student id!;exam name!{Spring Oral=Spring Oral,Autumn Oral=Autumn Oral,Grammar Final=Grammar Final};score:n;passed:b
d Teacher List | teachers | E | - | teacher no*;teacher name!;languages taught;active=true:b
d Open Day Guests | open day guests | P | email address | guest no*;email address!:e;heard about us{friend,poster,search}
k Student Directory | newsletter ok eq true | said yes to the newsletter
m Course Reminder | Courses
m Level Test Invite | Courses
m Open Day Thanks | Events
b Teacher Quote | Snippets
b Campus Photo | Snippets
t Parola Letter | Letters
a Enrolment Sync | Data In | Scheduled
a Exam Upload | Data In | Scheduled
a Open Day Cleanup | Events | Stopped
q Dropped Students | Reports
q Level Test Candidates | Courses
j Course Countdown | Courses | 3:Published
j Alumni Referral | Growth | 1:Draft
@ Fernhill Garden Centres | 2026-04-22 | upper | FHG | shopper | shoppers
d loyalty card holders | card holders | P | card number | card number*;email:e;postcode;home store{North Gate=North Gate,Mill Road=Mill Road,Riverside=Riverside};points:n;card level{G=green,B=bronze,S=silver};opted in{Y=yes,N=no}
d till receipts | receipts | E | card number | receipt number*;card number!;store{North Gate=North Gate,Mill Road=Mill Road,Riverside=Riverside};total!:m;bought at:d;payment{cash,card,voucher}
d plant catalogue | plants | E | - | plant code*;common name!;category{shrub,tree,herb,bulb};price!:m;in stock:b;frost hardy:b
d workshop signups | workshop signups | E | card number | signup number*;card number!;workshop!{Pruning Basics=Pruning Basics,Rose Care=Rose Care,Winter Pots=Winter Pots};signed up on:d;workshop date!:d;came:b
d spring sale mailing | spring sale contacts | P | email | card number*;email!:e;offer code
k loyalty card holders | opted in eq Y | opted in
m Spring Bulbs | Spring
m Workshop Reminder | Workshops
m Points Statement | Loyalty
b Store Finder | Common
b Frost Warning | Common
t Garden Letter | Layouts
a till feed | Imports | Scheduled
a points recount | Loyalty | Scheduled
a spring mailing prep | Spring | Paused
q lapsed card holders | Loyalty
q rose care waiting list | Workshops
j New Card Welcome | Loyalty | 4:Published
j Rose Lovers | Interests | 1:Stopped,2:Paused
@ Kunstkammer Museum | 2026-06-30 | camel | kkm | member | members
d friends of the museum | friends | P | friend id | friend id*;email!:e;full name;membership{single,family,patron};joined on:d;renews on:d;country{NLD=Netherlands,BEL=Belgium,LUX=Luxembourg}
d ticket orders | ticket orders | E | friend id | order id*;friend id!;exhibition!{Clay and Fire=Clay and Fire,Night Maps=Night Maps,Paper Cities=Paper Cities};tickets:n;ordered at:d;visit day:d;refunded=false:b
d donations | donations | E | friend id | donation id*;friend id!;amount!:m;given on:d;purpose{restoration,education,general}
d guided tours | tours | E | - | tour id*;guide name!;language{Dutch,French,English};capacity:n;cancelled=false:b
d consent register | consent records | P | friend id | friend id*;subject*{events,fundraising,shop};answer!{yes,no,unknown};recorded on:d
k consent register | subject eq events + answer eq yes | agreed to event mail
m Exhibition Opening | Exhibitions
m Donation Receipt | Fundraising
m Donation Receipt Yearly | Fundraising
b Opening Times | Elements
b Partner Logos | Elements
t Museum Column | Templates 2026
a ticket import | Feeds | Scheduled
a friends renewal check | Membership | Scheduled
a donation export | Finance | Paused
q renewals next month | Membership
q large donors | Fundraising
j Renewal Path | Membership | 1:Stopped,2:Stopped,3:Published
j Donor Care | Fundraising | 2:Published,3:Draft
@ Pedalo Bike Share | 2026-08-19 | dotted | pd | rider | riders
d rider accounts | riders | P | rider key | rider key*;contact email!:e;city{OSL=Oslo,CPH=Copenhagen,HEL=Helsinki};plan{day,month,year};signup date:d;blocked=false:b;marketing flag:n{1=on,0=off}
d trips | trips | E | rider key | trip key*;rider key!;start station!;end station;started at!:d;minutes:n;price:m
d stations | stations | E | - | station key*;station name!;city{OSL=Oslo,CPH=Copenhagen,HEL=Helsinki};docks:n;out of service=false:b
d damage reports | damage reports | E | rider key | report key*;rider key;bike key!;severity{low,medium,high};reported at:d;fixed at:d
d winter riders | winter riders | P | contact email | rider key*;contact email!:e;season trips:n | filtered=rider accounts
k rider accounts | marketing flag eq 1 | have marketing switched on
m Monthly Ride Summary | Service
m Damage Thank You | Service
m Winter Challenge | Winter
b App Store Links | Parts
b City Switcher | Parts
t Pedalo Shell | Shells
a trip loader | Pipelines | Scheduled
a station status pull | Pipelines | Scheduled
a winter challenge list | Winter | Stopped
q heavy riders | Insights
q open damage reports | Operations
j Second Ride Nudge | Growth | 5:Published
j Winter Challenge Flow | Winter | 1:Draft
@ Bark & Bowl Pet Food | 2026-11-03 | crm | BB | customer | customers
d Subscriber Accounts | accounts | P | account id | account id*;email!:e;pet type{dog,cat,rabbit};box size{S=small,M=medium,L=large};region{east,west,south};paused:b;email permission{granted,denied,pending}
d Box Deliveries | deliveries | E | account id | delivery id*;account id!;packed on:d;delivered on:d;carrier{GreenVan=GreenVan,ParcelPoint=ParcelPoint};damaged=false:b
d Recipe Feedback | feedback entries | E | account id | feedback id*;account id!;recipe!{Salmon Supper=Salmon Supper,Turkey Feast=Turkey Feast};stars!:n;comment
d Vet Partners | vet partners | E | - | partner id*;clinic name!;region{east,west,south};contract ends:d
d Holiday Box Audience | holiday box contacts | P | email | account id*;email!:e;tier
k Subscriber Accounts | email permission eq granted | gave email permission
m Box Shipped | Delivery
m Holiday Box Teaser | Holiday
m Holiday Box Final Days | Holiday
b Feeding Guide Dog | Guides
b Feeding Guide Cat | Guides
t Bowl Layout | Layouts
a account delta | Load | Scheduled
a delivery status import | Load | Scheduled
a holiday audience refresh | Holiday | Scheduled
q paused over 60 days | Retention
q holiday box pick | Holiday
j Unpause Me | Retention | 2:Published
j Puppy to Adult | Lifecycle | 1:Paused
@ Hellotel Mobile | 2026-01-27 | snake | ht | subscriber line | subscribers
d line master | lines | P | line id | line id*;billing email:e;segment{prepaid,postpaid,business};activated on:d;contract end:d;data gb:n;roaming:b
d topups | top-ups | E | line id | topup id*;line id!;value!:m;channel{shop,app,sms};topped up at:d
d support cases | support cases | E | line id | case id*;line id!;topic{billing,network,device};opened on:d;closed on:d;escalated=false:b
d channel consent mail | mail consents | P | line id | line id*;state!{OK=given,NO=refused};updated on:d
d channel consent sms | sms consents | P | line id | line id*;state!{OK=given,NO=refused};updated on:d
d port out risk | port-out risks | P | line id | line id*;risk score:n
k channel consent mail | state eq OK | gave mail consent
m Bill Is Ready | Billing
m Roaming Tips | Travel
m Contract Renewal Offer | Retention
b Network Status Bar | Bars
b Legal Footer Prepaid | Legal Text
b Legal Footer Business | Legal Text
t Hellotel Basic | Skeleton
a line master load | ETL | Scheduled
a consent merge | Compliance | Scheduled
a churn scoring | Models | Paused
q contracts ending soon | Retention
q night topups | Insights
j Contract Renewal | Retention | 6:Stopped,7:Published
j Roaming Welcome | Travel | 1:Published
@ Schneekopf Ski Resort | 2026-12-14 | dated | SK | guest | guests
d Season Pass Holders | pass holders | P | pass number | pass number*;mail!:e;age group{child,adult,senior};pass type{full,midweek,night};valid until:d;home country{CHE=Switzerland,ITA=Italy,CZE=Czechia}
d Lift Scans | lift scans | E | pass number | scan number*;pass number!;lift{Gipfel=Gipfel,Talblick=Talblick};scanned at!:d
d Ski School Groups | ski school bookings | E | pass number | group booking*;pass number!;lesson type{ski,snowboard};booked on:d;first lesson:d;persons:n
d Snow Reports | snow reports | E | - | report day*:d;depth cm:n;slopes open:n;avalanche level:n
d Mail Permissions | mail permissions | P | pass number | pass number*;allowed!{TRUE=allowed,FALSE=not allowed};since:d
k Mail Permissions | allowed eq TRUE | allow mail
m Fresh Snow Alert | Alerts
m Pass Renewal | Season Pass
m Ski School Confirmation | School
b Slope Status | Live Blocks
b Parking Info | Live Blocks
t Alpine Frame | Frames
a Lift Scan Import | Night Jobs | Scheduled
a Snow Report Pull | Morning Jobs | Scheduled
a Pass Renewal Wave | Season Pass | Paused
q Passes Expiring | Season Pass
q Powder Fans | Alerts
j Pass Renewal Journey | Season Pass | 1:Published,2:Draft
j First Lesson | School | 3:Published
@ Open Hands Charity | 2026-03-05 | camel | oh | supporter | supporters
d supporter base | supporters | P | supporter ref | supporter ref*;email!:e;preferred name;region{highlands,lowlands,islands};first gift on:d;gift aid:b;contact by mail{yes,no,not asked}
d gifts | gifts | E | supporter ref | gift ref*;supporter ref!;amount!:m;frequency{once,monthly,yearly};appeal!{Warm Homes=Warm Homes,School Meals=School Meals};received on:d
d volunteers | volunteers | P | supporter ref | supporter ref*;skill{driving,cooking,teaching};hours per week:n;checked:b
d appeal calendar | appeals | E | - | appeal code*;appeal name!;opens on:d;closes on:d;goal!:m
d lapsed givers | lapsed givers | P | email | supporter ref*;email!:e;last gift:m
k supporter base | contact by mail eq yes | are happy to get mail
m Warm Homes Appeal | Appeals
m School Meals Appeal | Appeals
m Thank You Gift | Thanks
b Impact Numbers | Stories
b Volunteer Quote | Stories
t Plain Appeal | Appeal Layouts
a gift import | Finance | Scheduled
a volunteer sync | People | Scheduled
a lapsed giver scan | Appeals | Scheduled
q monthly givers | Appeals
q volunteers without check | People
j First Gift | Stewardship | 2:Published
j Lapsed Giver Return | Appeals | 1:Stopped,2:Stopped,3:Paused
@ Eikenhout Furniture | 2026-05-29 | pascal | EIK | buyer | buyers
d Buyer Records | buyers | P | buyer no | buyer no*;e mail!:e;last name;billing country{NL=Netherlands,FR=France,AT=Austria};delivery country{NL=Netherlands,FR=France,AT=Austria};trade customer:b
d Furniture Orders | furniture orders | E | buyer no | order no*;buyer no!;product line{Oak,Linen,Steel};order total!:m;placed on:d;promised for:d;state{new,production,delivered,returned}
d Showroom Visits | showroom visits | E | buyer no | visit no*;buyer no!;showroom{Utrecht,Lyon,Vienna};visited on:d;advisor
d Fabric Samples | sample requests | E | e mail | request no*;e mail!:e;fabric!;sent on:d;requested on:d
d Trade Partners | trade partners | P | e mail | partner no*;e mail!:e;discount percent:n | bu=Benelux
d Trade Partners | trade partners | P | e mail | partner no*;e mail!:e;discount percent:n | bu=France
m Order In Production | Orders
m Delivery Slot | Orders
m Trade Price List | Trade
b Care Instructions Oak | Care
b Care Instructions Linen | Care
t Eikenhout Classic | Classics
a Order State Import | ERP | Scheduled
a Showroom Visit Load | ERP | Scheduled
a Trade Price Mailing | Trade | Stopped
q Late Deliveries | Orders
q Samples Without Order | Growth
j After Delivery Care | Orders | 1:Published
j Sample Follow Up | Growth | 1:Stopped,2:Published,3:Draft
@ Havenport Insurance | 2026-07-16 | upper | HPI | policyholder | policyholders
d policyholders | policyholders | P | holder id | holder id*;email:e;birth year:n;postal area;paperless:b;agent code
d policies | policies | E | holder id | policy id*;holder id!;cover{home,travel,boat};premium!:m;starts on!:d;ends on:d;auto renew=true:b
d claims | claims | E | holder id | claim id*;holder id!;policy id!;claim state{open,paid,rejected};claimed amount!:m;incident on:d;filed on:d
d agents | agents | E | - | agent code*;agent name!;office{harbour,centre,airport};leaves on:d
d permission history | permission records | E | holder id | record id*;holder id!;purpose{marketing,service,research};granted:b;logged on:d
k permission history | purpose eq marketing + granted eq true | granted marketing permission
m Policy Documents | Service
m Renewal Notice | Renewals
m Boat Season Tips | Tips
b Claim Hotline | Contact Blocks
b Agent Card | Contact Blocks
t Formal Letter | Letters
a policy nightly load | Core | Scheduled
a claims hourly load | Core | Scheduled
a renewal selection | Renewals | Scheduled
q policies ending in 45 days | Renewals
q claims without agent | Service
j Renewal Reminder Path | Renewals | 9:Published,10:Draft
j Claim Updates | Service | 4:Published
@ Rovers United FC | 2026-08-07 | dotted | ru | fan | fans
d fan profiles | fans | P | fan id | fan id*;email!:e;favourite stand{north,south,family};birthday:d;season ticket:b;sms ok:b;email ok:b
d match tickets | match tickets | E | fan id | ticket id*;fan id!;match!{Rovers v Albion=Rovers v Albion,Rovers v Harriers=Rovers v Harriers};price:m;sold on:d;match day!:d;scanned:b
d shop orders | shop orders | E | fan id | shop order id*;fan id!;item{shirt,scarf,mug};size;total!:m;ordered on:d
d stadium gates | gates | E | - | gate id*;stand{north,south,family};open=true:b
d kids club | kids club members | P | parent email | child id*;parent email!:e;child name;age:n
k fan profiles | email ok eq true | allow email
m Matchday Guide | Matchday
m Shirt Launch | Shop
m Kids Club Newsletter | Kids
b Next Fixture | Dynamic
b Sponsor Row | Dynamic
t Club Colours | Designs
a ticket sales sync | Ticketing | Scheduled
a shop order sync | Shop | Scheduled
a birthday mail run | Kids | Paused
q unscanned tickets | Ticketing
q shirt buyers | Shop
j Matchday Countdown | Matchday | 12:Published
j Season Ticket Renewal | Ticketing | 2:Stopped,3:Draft
@ Brightpath Recruiting | 2026-10-12 | crm | BP | candidate | candidates
d Candidate Pool | candidates | P | candidate ref | candidate ref*;email!:e;job family{nursing,logistics,software};current country{PT=Portugal,RO=Romania};target country{NO=Norway,DK=Denmark};available from:d;blacklisted=false:b
d Job Applications | applications | E | candidate ref | application ref*;candidate ref!;vacancy code!;stage{new,interview,offer,rejected};applied on:d;decided on:d
d Vacancies | vacancies | E | - | vacancy code*;job title!;target country{NO=Norway,DK=Denmark};salary:m;closes on:d;remote:b
d Job Alert Consent | alert consents | P | candidate ref | candidate ref*;alert consent!{IN=in,OUT=out};frequency{daily,weekly}
d Interview Slots | interview slots | E | candidate ref | slot ref*;candidate ref;interviewer!;slot day!:d;confirmed:b
k Job Alert Consent | alert consent eq IN | signed up for job alerts
m Job Alert Weekly | Alerts
m Job Alert Daily | Alerts
m Interview Invitation | Process
b Recruiter Signature | Signatures
b Visa Checklist | Help Texts
t Brightpath Mail | Masters
a candidate import | ATS | Scheduled
a vacancy import | ATS | Scheduled
a job alert build | Alerts | Scheduled
q nurses ready to move | Alerts
q stale applications | Process
j Interview Preparation | Process | 2:Published
j Silent Candidates | Reactivation | 1:Draft
@ Bean Harbour Roasters | 2026-09-25 | snake | bh | cafe | cafes
d wholesale cafes | cafes | P | cafe code | cafe code*;order email!:e;owner name;city{Porto,Ghent,Malmo};credit limit:m;active:b;news by mail{Y=yes,N=no}
d bean orders | bean orders | E | cafe code | order code*;cafe code!;roast{light,medium,dark};kilos!:n;ordered on:d;ship by:d;invoiced:b
d tasting events | tasting guests | E | cafe code | guest code*;cafe code!;tasting!{Kenya Table=Kenya Table,Brazil Table=Brazil Table};guests:n;attended:b
d machine service | service visits | E | cafe code | service code*;cafe code!;machine model;last service:d;next service:d
d price list q4 | prices | E | - | bean code*;bean name!;price per kilo!:m;organic:b
k wholesale cafes | news by mail eq Y | want news by mail
m New Harvest | Coffee News
m Service Due | Machines
m Order Cutoff Reminder | Orders
b Roast Scale | Icons
b Delivery Days | Info
t Harbour Letter | Letterforms
a bean order import | Orders | Scheduled
a service reminder list | Machines | Scheduled
a price list upload | Pricing | Stopped
q cafes without order 30d | Sales
q organic buyers | Sales
j New Cafe Setup | Sales | 1:Published
j Service Reminder | Machines | 2:Paused
@ Lumen Cinemas | 2026-12-02 | camel | lc | visitor | visitors
d film club | film club members | P | club no | club no*;email!:e;favourite genre{drama,horror,comedy,animation};home cinema{Plaza,Odeon Hill=Odeon Hill};joined:d;free tickets:n
d screenings | screenings | E | - | screening no*;film title!;cinema{Plaza,Odeon Hill=Odeon Hill};starts at!:d;seats sold:n;subtitled:b
d snack orders | snack orders | E | club no | snack no*;club no!;item{popcorn,nachos,soda};amount:m;ordered at:d
d preview night rsvp | preview replies | E | club no | reply no*;club no!;preview!{Horror Preview=Horror Preview,Family Preview=Family Preview};coming:b;replied on:d
d contact choices | contact choices | P | club no | club no*;channel*{email,push,post};choice!{yes,no}
k contact choices | channel eq email + choice eq yes | chose email
m This Week On Screen | Weekly
m Preview Invitation | Previews
m Free Ticket Waiting | Club
b Trailer Button | Buttons and Bars
b Age Rating Icons | Buttons and Bars
t Dark Screen | Themes
a screening schedule feed | Programme | Scheduled
a free ticket credit | Club | Scheduled
a preview invitation run | Previews | Paused
q horror fans | Weekly
q unused free tickets | Club
j Club Birthday | Club | 1:Published,2:Draft
j Preview Follow Up | Previews | 1:Stopped
@ Northcape University Alumni | 2026-05-06 | dated | NCU | graduate | graduates
d Alumni Directory | alumni | P | alumni id | alumni id*;private email!:e;faculty{law,medicine,engineering};graduated in:n;living in{CA=Canada,NZ=New Zealand,IN=India};mentor:b
d Reunion Replies | reunion replies | E | alumni id | reply id*;alumni id!;reunion!{Class of 1996=Class of 1996,Class of 2006=Class of 2006};guests:n;coming:b;replied on:d
d Fund Pledges | pledges | E | alumni id | pledge id*;alumni id!;pledged amount!:m;paid amount:m;pledged on:d;due on:d
d Mentor Matches | mentor matches | E | alumni id | match id*;alumni id!;student name!;started on:d;ended on:d
d Mailing Preferences | mailing preferences | P | alumni id | alumni id*;magazine:b;fundraising:b;events:b
m Reunion Invitation | Reunions
m Pledge Reminder | Fund
m Alumni Magazine Autumn | Magazine
b Dean Portrait | Portraits
b Chapter List | Lists
t Crest Header | Headers
a Alumni Address Update | Registry | Scheduled
a Pledge Payment Import | Fund | Scheduled
a Reunion List Build | Reunions | Stopped
q Pledges Past Due | Fund
q Mentors Free | Mentoring
j Graduation Handover | Lifecycle | 1:Published
j Pledge Follow Up | Fund | 3:Published,4:Draft
@ Greenleaf Pharmacy | 2026-02-26 | upper | GLP | client | clients
d care card clients | clients | P | card id | card id*;email:e;pharmacy{Old Town=Old Town,Station=Station};card since:d;newsletter{subscribed,unsubscribed,never asked}
d reservations | reservations | E | card id | reservation id*;card id!;product code!;reserved on:d;collected on:d;reservation state{waiting,collected,expired}
d products | products | E | - | product code*;product name!;shelf{skin,cold,vitamins};price!:m;discontinued=false:b
d flu shot days | flu shot bookings | E | card id | slot id*;card id!;shot day!{Monday Clinic=Monday Clinic,Saturday Clinic=Saturday Clinic};turned up:b
d skin care mailing | skin care contacts | P | email | card id*;email!:e;sample code
k care card clients | newsletter eq subscribed | subscribed to the newsletter
m Reservation Ready | Pickup
m Skin Care Week | Offers
m Flu Shot Reminder | Health
b Pharmacist Tip | Tips
b Emergency Service Dates | Tips
t Leaf Template | Leaf
a reservation status feed | Pickup | Scheduled
a product import | Catalogue | Scheduled
a skin care list | Offers | Paused
q uncollected reservations | Pickup
q vitamin buyers | Offers
j Pickup Reminder | Pickup | 3:Published
j Care Card Start | Loyalty | 1:Stopped,2:Stopped,3:Published
@ Tidywork Software | 2026-11-18 | pascal | TW | user | users
d Workspace Users | users | P | user id | user id*;work email!:e;role{admin,editor,viewer};plan{free,team,enterprise};created on:d;last login:d;product updates:b
d Trial Accounts | trials | E | user id | trial id*;user id!;trial start!:d;trial end:d;converted=false:b;seats:n
d Feature Usage | usage records | E | user id | usage id*;user id!;feature{boards,reports,automations};uses:n;used on:d
d Webinar Attendance | webinar attendees | E | user id | seat id*;user id!;webinar!{Reports 101=Reports 101,Admin Basics=Admin Basics};joined:b;questions:n
d Partner Resellers | resellers | E | - | reseller id*;company!;tier{gold,silver};country{SG=Singapore,KR=South Korea,JP=Japan}
k Workspace Users | product updates eq true | want product updates
m Trial Ending | Trials
m Trial Extended | Trials
m Release Notes November | Releases
b Upgrade Button | Actions
b Support Links | Actions
t Tidy Mail | Core
a Usage Hourly | Telemetry | Scheduled
a Trial Status Update | Trials | Scheduled
a Reseller Export | Partners | Stopped
q Inactive Admins | Success
q Trials Not Converted | Trials
j Trial Coaching | Trials | 6:Published,7:Draft
j Admin Onboarding | Success | 2:Published
@ Metroline City Transport | 2026-06-09 | snake | ml | commuter | commuters
d travel card owners | card owners | P | card ref | card ref*;email:e;zone{inner,outer,airport};card kind{adult,student,senior};expires on:d;auto topup:b;service mail{on,off}
d journeys taken | rides | E | card ref | ride ref*;card ref!;line{red,blue,green};tapped in!:d;tapped out:d;fare:m
d lost property | lost items | E | finder email | item ref*;finder email:e;item kind{bag,phone,umbrella};found on:d;collected=false:b
d line notices | line notices | E | - | notice ref*;line{red,blue,green};starts on:d;ends on:d;severity{minor,major}
d student renewals | student renewals | P | email | card ref*;email!:e;school name | filtered=travel card owners
k travel card owners | service mail eq on | have service mail on
m Card Expiring | Cards
m Line Closure Notice | Notices
m Student Proof Needed | Students
b Line Map Red | Maps
b Line Map Blue | Maps
t Metroline Notice | Notice Layouts
a tap data import | Data | Scheduled
a card expiry scan | Cards | Scheduled
a student proof chase | Students | Paused
q cards expiring 14d | Cards
q airport commuters | Insights
j Card Renewal | Cards | 1:Stopped,2:Published
j Line Closure Alerts | Notices | 1:Published
@ Cellar Nine Wines | 2026-10-30 | dated | C9 | collector | collectors
d Collector File | collectors | P | collector no | collector no*;mail!:e;taste{red,white,sparkling};ships to{BE=Belgium,LU=Luxembourg};invoiced in{BE=Belgium,LU=Luxembourg};vip:b;no marketing:b
d Case Orders | case orders | E | collector no | case no*;collector no!;grape{Riesling,Syrah,Gamay};bottles!:n;order value!:m;ordered on:d;delivered on:d
d Tasting Evenings | tasting bookings | E | collector no | booking no*;collector no!;evening!{Loire Evening=Loire Evening,Mosel Evening=Mosel Evening};seats:n;showed up:b
d Vineyards | vineyards | E | - | vineyard no*;vineyard name!;hectares:n;organic:b;contract until:d
d Christmas Case List | christmas case contacts | P | mail | collector no*;mail!:e;last case
k Collector File | no marketing eq false | have not objected to marketing
m Harvest Report | Editorial
m Christmas Case Preview | Christmas
m Christmas Case Reminder | Christmas
b Grape Guide | Guides
b Shipping Costs | Info Strips
t Cellar Card | Cards Layout
a Case Order Import | Warehouse | Scheduled
a Tasting Seat Update | Events | Scheduled
a Christmas List Build | Christmas | Scheduled
q Collectors Without Order | Reactivation
q Riesling Lovers | Editorial
j Tasting Follow Up | Events | 2:Published
j Christmas Case Series | Christmas | 1:Draft
`;
/** Held out: no training example uses these two. They measure how well a model copes with an account it has never seen. */
export const HELD_OUT = `
@ Skylark Regional Air | 2026-04-14 | crm | SRA | flyer | flyers
d Flyer Accounts | flyers | P | flyer no | flyer no*;email!:e;home airport{BGO=Bergen Flesland,TRD=Trondheim,AES=Alesund};tier{basic,plus,elite};miles:n;offers by mail{Y=yes,N=no}
d Seat Bookings | seat bookings | E | flyer no | locator*;flyer no!;fare class{light,flex};booked on:d;flight day!:d;bags:n;no show=false:b
d Baggage Cases | baggage cases | E | flyer no | bag case*;flyer no!;case state{open,found,paid};opened on:d;closed on:d;payout:m
d Lounge Events | lounge guests | E | flyer no | lounge pass*;flyer no!;lounge event!{Jazz Lounge=Jazz Lounge,Chef Lounge=Chef Lounge};came along:b
d Airport Codes | airports | E | - | airport code*;airport name!;runways:n;seasonal:b
k Flyer Accounts | offers by mail eq Y | want offers by mail
m Checkin Open | Flight Mails
m Miles Statement April | Miles
m Miles Statement March | Miles
b Baggage Rules | Rules
b Upgrade Teaser | Rules
t Skylark Ticket | Ticket Layouts
a Booking Stream | Integration Jobs | Scheduled
a Miles Posting | Integration Jobs | Scheduled
a Elite Tier Review | Miles Jobs | Paused
q Elite Near Miss | Miles Queries
q Unclaimed Bags | Service Queries
j Checkin Countdown | Flight Flows | 3:Published
j Tier Upgrade Hooray | Miles Flows | 1:Published,2:Draft
@ Tinkertoys Online Shop | 2026-12-09 | camel | tt | parent | parents
d parent accounts | parents | P | parent no | parent no*;email!:e;children:n;country{SI=Slovenia,SK=Slovakia,HU=Hungary};wishlist mail:b;club member:b
d toy orders | toy orders | E | parent no | toy order no*;parent no!;toy group{puzzles,trains,dolls};order sum!:m;bought on:d;shipped on:d;gift wrapped:b
d wishlist items | wishlist items | E | parent no | wish no*;parent no!;toy name!;added on:d;still wanted=true:b
d toy catalogue | toys | E | - | toy no*;toy name!;minimum age:n;price!:m;recalled=false:b
d advent calendar list | advent contacts | P | email | parent no*;email!:e;door number:n
k parent accounts | wishlist mail eq true | allow wishlist mail
m Advent Door One | Advent
m Advent Last Doors | Advent
m Order Packed | Shop Mails
b Safety Notice Small Parts | Safety
b Age Labels | Safety
t Toybox Mail | Toybox
a toy order feed | Shop Jobs | Scheduled
a wishlist price check | Shop Jobs | Scheduled
a advent list build | Advent Jobs | Stopped
q wishlists with discount | Shop Queries
q train fans | Shop Queries
j Advent Doors | Advent Flows | 1:Published
j Birthday Wishlist | Club Flows | 2:Paused
`;
/** Only for the contrast validation set. */
export const CONTRAST_HELD_OUT = `
@ Saltwind Sailing School | 2026-06-17 | pascal | SW | sailor | sailors
d Sailor Register | sailors | P | sailor no | sailor no*;email!:e;nickname;skill{novice,skipper,racer};swims:b
d Boat Hires | boat hires | E | sailor no | hire no*;sailor no!;boat class{dinghy,yacht};hired on:d;hours:n
d Mooring Fees | mooring fees | E | - | fee no*;sailor no!;fee due!:m;overdue:b
d Boat Inventory | boats | E | - | hull no*;boat name!;seats:n
k Sailor Register | swims eq true | can swim
m Regatta Invitation | Races
m Hire Receipt | Hires
b Weather Disclaimer | Legal
t Saltwind Frame | Frames
a Hire Import | Loads | Scheduled
a Fee Reminder Run | Finance | Paused
q Overdue Moorings | Finance
q Racers This Year | Races
j Novice Progress | Lessons | 1:Published
j Regatta Countdown | Races | 2:Draft
@ Copperleaf Libraries | 2026-10-05 | snake | cl | reader | readers
d reader cards | readers | P | card no | card no*;email!:e;age group{child,teen,adult};expires on:d;fines:m
d loans | loans | E | card no | loan no*;card no!;title!;loaned on:d;renewals:n
d reading rooms | rooms | E | - | room no*;room name!;chairs:n;quiet:b
d book requests | book requests | E | card no | request no*;card no!;wanted title;state{open,bought,declined}
k reader cards | age group eq adult | are adults
m Overdue Notice | Loans
m New Arrivals Digest | News
b Opening Times | Shared
t Copperleaf Letter | Letters
a loan export | Nightly | Scheduled
a request cleanup | Weekly | Stopped
q readers with fines | Reports
q popular titles | Reports
j Card Renewal | Service | 1:Stopped,2:Published
j Teen Book Club | Clubs | 1:Published
@ Orbita Coworking | 2026-03-24 | crm | OR | tenant | tenants
d Tenant List | tenants | P | tenant no | tenant no*;email!:e;desk type{hot,fixed,office};since:d;parking:b
d Room Bookings | room bookings | E | tenant no | booking no*;tenant no!;room size{small,large};guests:n;catering:b
d Invoices Sent | invoices | E | - | invoice no*;tenant no!;total!:m;settled:b
d Coffee Orders | coffee orders | E | tenant no | order no*;tenant no!;cups:n
k Tenant List | parking eq true | rent a parking spot
m Desk Upgrade Offer | Sales
m Invoice Cover Mail | Billing
b House Rules | Shared
t Orbita Basic | Basics
a Invoice Handover | Billing Jobs | Scheduled
a Tenant Refresh | Core Jobs | Scheduled
q Tenants Without Desk | Core
q Heavy Coffee Users | Fun
j Move In Guide | Onboarding | 1:Published,2:Draft
j Lease Ending Soon | Retention | 1:Published
`;
