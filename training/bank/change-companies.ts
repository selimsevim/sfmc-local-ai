// New fictional companies for the examples about changes. Same format as companies.ts. HELD ones are for development only.
export const CHANGE_COMPANIES = `
@ Saltmarsh Kayak Tours | 2026-04-14 | pascal | SK | paddler | paddlers
d Paddler List | paddlers | P | paddler id | paddler id*;email!:e;first name;skill level{beginner,steady,expert};signed waiver:b
d Tour Slots | tour slots | E | - | slot id*;river{Esk,Tay,Don};starts at:d;seats:n
d Tide Notes | tide notes | E | - | note id*;noted on:d;height cm:n
d Gear Hire | gear hires | E | paddler id | hire id*;paddler id!;item;deposit:m;returned:b
m Tide Warning | Alerts
m Packing List | Before The Trip
b Safety Box | Bits
t River Base | Layouts
a Slot Refresh | Feeds | Scheduled
a Hire Cleanup | Feeds | Paused
q Open Slots | Planning
q Unreturned Gear | Planning
j Before You Paddle | Trips | 1:Stopped,2:Published
@ Quillon Pen Works | 2026-07-02 | snake | qp | collector | collectors
d collector book | collectors | P | collector no | collector no*;mail!:e;city;favourite nib{fine,medium,broad}
d nib orders | nib orders | E | collector no | order no*;collector no!;nib size;ordered on:d;price:m;state{open,sent,returned}
d ink samples | ink samples | E | collector no | sample no*;collector no!;ink name;liked:b
d repair desk | repairs | E | collector no | repair no*;collector no!;fault;finished on:d
m Ink Of The Month | Regulars
m Repair Finished | Service
b Nib Chart | Pieces
t Pen Letter | Bases
a order pull | Inbound | Scheduled
a ink sample mailing | Outbound | Scheduled
q late repairs | Service
q broad nib fans | Outbound
j New Collector | Welcome | 1:Published,2:Draft
@ Orchard Lane Cider | 2026-10-05 | upper | OLC | taster | tasters
d taster club | tasters | P | taster id | taster id*;email!:e;village;adult checked:b;joined on:d
d barrel log | barrels | E | - | barrel id*;apple kind{Dabinett,Bramley,Foxwhelp};filled on:d;litres:n
d press days | press days | E | taster id | visit id*;taster id!;press day:d;guests:n
d bottle sales | bottle sales | E | taster id | sale id*;taster id!;sold on:d;bottles:n;paid:m
m Press Day Invite | Autumn
m Cellar Letter | Regular
b Apple Banner | Parts
t Cider Frame | Frames
a sales load | Loads | Scheduled
a press day reminder | Mailings | Paused
q big buyers | Lists
q empty barrels | Lists
j Harvest Series | Seasons | 1:Draft
@ Tinplate Toys | 2026-05-19 | camel | TT | parent | parents
d parent accounts | parents | P | parent id | parent id*;email!:e;surname;child age:n;club member:b
d toy returns | toy returns | E | parent id | return id*;parent id!;toy code;reason{broken,late,unwanted};returned on:d
d wish lists | wishes | E | parent id | wish id*;parent id!;toy code;added on:d
d toy catalogue | toys | E | - | toy code*;toy name;price:m;in stock:b
m Birthday Card | Family
m Return Label | Service
b Toy Row | Elements
t Playful Base | Bases
a catalogue sync | Sync | Scheduled
a birthday picks | Family | Scheduled
q birthdays ahead | Family
q broken toys | Service
j Birthday Countdown | Family | 1:Stopped,2:Published,3:Draft
@ Fjordlight Radio | 2026-03-23 | dotted | fr | listener | listeners
d listener panel | listeners | P | listener id | listener id*;mail!:e;age band{young,middle,senior};town
d song votes | votes | E | listener id | vote id*;listener id!;song title;points:n;voted on:d
d studio visits | studio visits | E | listener id | visit id*;listener id!;visit date:d;group size:n
d prize draws | prize entries | E | listener id | entry id*;listener id!;prize;won:b
m Weekly Playlist | Shows
m You Won | Prizes
b On Air Badge | Blocks
t Radio Sheet | Sheets
a vote count | Nightly | Scheduled
a prize picker | Nightly | Paused
q top songs | Charts
q prize winners | Prizes
j Panel Welcome | Panel | 2:Published
@ Granite Peak Physio | 2026-08-11 | crm | GP | client | clients
d client file | clients | P | client no | client no*;email!:e;clinic{North,South};therapist;reminders ok:b
d session diary | sessions | E | client no | session no*;client no!;held on:d;minutes:n;came:b
d exercise plans | plans | E | client no | plan no*;client no!;focus{back,knee,neck};starts:d;ends:d
d referral notes | referrals | E | client no | referral no*;client no!;doctor;received on:d
m Session Reminder | Appointments
m Plan Ready | Plans
b Stretch Tip | Tips
t Clinic Sheet | Sheets
a diary import | Imports | Scheduled
a reminder build | Appointments | Scheduled
q missed sessions | Appointments
q plans ending | Plans
j Recovery Path | Care | 1:Published
@ Maple Street Library | 2026-11-30 | dated | ML | reader | readers
d reader cards | readers | P | card no | card no*;email!:e;branch{Central,Harbour,Hill};newsletter:b
d book loans | loans | E | card no | loan no*;card no!;title;due on:d;returned:b
d story hours | story hours | E | card no | seat no*;card no!;session date:d;children:n
d fine ledger | fines | E | card no | fine no*;card no!;amount:m;settled:b
m Due Soon | Loans
m Story Hour News | Events
b Branch Hours | Common
t Library Page | Pages
a loan feed | Feeds | Scheduled
a fine letters | Loans | Paused
q overdue loans | Loans
q story regulars | Events
j First Card | Joining | 1:Stopped,2:Published
@ Velvet Hour Theatre | 2026-02-26 | camel | VH | patron | patrons
d patron list | patrons | P | patron id | patron id*;email!:e;seat wish{stalls,balcony};friend since:d
d ticket sales | tickets | E | patron id | ticket id*;patron id!;play;evening:d;price:m
d coat check | coats | E | patron id | tag id*;patron id!;hung on:d;collected:b
d cast calls | cast calls | E | - | call id*;actor;role;called on:d
m Curtain Up | Season
m Lost Coat | House
b Play Teaser | Bits
t Stage Base | Bases
a ticket import | Imports | Scheduled
a season mailing build | Season | Scheduled
q front row patrons | Season
q coats left behind | House
j Season Opener | Season | 1:Published,2:Draft
@ Copper Kettle Catering | 2026-06-16 | snake | ck | host | hosts
d host register | hosts | P | host no | host no*;email!:e;company;region{east,west}
d menu picks | menu picks | E | host no | pick no*;host no!;menu{garden,seafood,classic};picked on:d
d event bookings | bookings | E | host no | booking no*;host no!;event day:d;guests:n;deposit paid:b
d staff shifts | shifts | E | - | shift no*;waiter;shift day:d;hours:n
m Menu Card | Sales
m Deposit Reminder | Billing
b Kettle Logo | Brand
t Catering Letter | Bases
a booking feed | Inbound | Scheduled
a deposit chaser | Billing | Paused
q unpaid deposits | Billing
q next week events | Planning
j After The Party | Follow Up | 1:Published
@ Bluefin Aquarium | 2026-09-22 | upper | BA | visitor | visitors
d season visitors | visitors | P | visitor id | visitor id*;email!:e;pass kind{single,family};valid until:d
d feeding shows | feeding shows | E | - | show id*;tank;show time:d;places:n
d school groups | school groups | E | visitor id | group id*;visitor id!;school;pupils:n;visit day:d
d gift orders | gift orders | E | visitor id | order id*;visitor id!;item;ordered on:d;total:m
m Feeding Times | Visits
m Pass Expiring | Passes
b Shark Header | Headers
t Ocean Base | Bases
a pass expiry check | Passes | Scheduled
a show planner | Visits | Scheduled
q passes ending | Passes
q large groups | Visits
j Pass Holder Path | Passes | 1:Stopped,2:Published
`;
export const CHANGE_HELD = `
@ Windmill Pottery Classes | 2026-05-07 | pascal | WP | potter | potters
d Potter Roll | potters | P | potter id | potter id*;email!:e;evening group{Monday,Thursday};own tools:b
d Kiln Firings | firings | E | - | firing id*;fired on:d;degrees:n;shelf
d Clay Orders | clay orders | E | potter id | order id*;potter id!;clay kind;kilos:n;ordered on:d
m Glaze Workshop | Workshops
t Studio Base | Bases
a Clay Reorder | Stock | Scheduled
q Low Clay | Stock
j First Evening | Welcome | 1:Published
@ Northgate Dog School | 2026-10-20 | snake | nd | handler | handlers
d handler list | handlers | P | handler no | handler no*;email!:e;dog name;class{puppy,agility}
d class places | places | E | handler no | place no*;handler no!;class day:d;attended:b
d vaccine checks | vaccine checks | E | handler no | check no*;handler no!;checked on:d;valid:b
m Puppy Welcome | Classes
t Paw Letter | Bases
a class list build | Classes | Paused
q missing vaccines | Checks
j Puppy Steps | Classes | 1:Stopped,2:Published
@ Harbour Yoga Collective | 2026-01-15 | camel | HY | guest | guests
d guest cards | guests | P | guest id | guest id*;email!:e;favourite class;mat number:n
d class visits | visits | E | guest id | visit id*;guest id!;visit day:d;teacher
d retreat signups | retreat signups | E | guest id | signup id*;guest id!;retreat;room
m Retreat Invite | Retreats
t Calm Base | Bases
a visit import | Imports | Scheduled
q regular guests | Lists
j Retreat Countdown | Retreats | 1:Draft
`;
