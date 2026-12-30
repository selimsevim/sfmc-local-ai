// New fictional companies for round 3. Same format as companies.ts. HELD ones are for development only.
export const STEP_COMPANIES = `
@ Birchwater Ferries | 2026-04-22 | upper | BF | passenger | passengers
d passenger master | passengers | P | passenger id | passenger id*;email!:e;first name;home port{Larvik,Skagen,Kiel};deck club:b;joined on:d
d crossings | crossings | E | passenger id | crossing id*;passenger id!;route{North,South,Islands};sails on:d;cabin{inside,outside,suite};fare:m
d onboard sales | onboard sales | E | passenger id | sale id*;passenger id!;shop{Cafe,Kiosk,Deli};amount:m;sold on:d
d delay log | delays | E | - | delay id*;route{North,South,Islands};minutes:n;logged on:d
m Boarding Reminder | Service
m Deck Club News | Club
q daily crossings | Lists
q cabin upsell | Sales
q deck club members | Club
a morning load | Loads | Scheduled
a cabin mailing | Mailings | Paused
j Welcome Aboard | Trips | 1:Stopped,2:Published
@ Larkspur Garden Supply | 2026-05-06 | pascal | LG | gardener | gardeners
d Gardener List | gardeners | P | gardener id | gardener id*;email!:e;last name;region{East,West,Highlands};newsletter:b
d Seed Orders | seed orders | E | gardener id | order id*;gardener id!;seed type{Herb,Flower,Vegetable};status{Open,Shipped,Cancelled};ordered on:d;total:m
d Workshop Seats | workshop seats | E | gardener id | seat id*;gardener id!;workshop;held on:d;paid:b
d Catalogue Requests | catalogue requests | E | gardener id | request id*;gardener id!;season{Spring,Autumn};sent:b
m Seed Calendar | Regular
b Frost Banner | Pieces
q Open Seed Orders | Sales
q Unpaid Seats | Workshops
q Spring Catalogue Audience | Mailings
a Nightly Seed Import | Imports | Scheduled
a Workshop Mailing | Mailings | Scheduled
j First Garden | Welcome | 1:Published
@ Cobalt Cycle Works | 2026-08-19 | crm | CC | rider | riders
d riders | riders | P | rider no | rider no*;mail!:e;nickname;frame size{S,M,L,XL};insured:b;birth year:n
d repair jobs | repair jobs | E | rider no | job no*;rider no!;stage{Waiting,On Stand,Done};cost:m;brought in:d
d test rides | test rides | E | rider no | ride no*;rider no!;model;ridden on:d;score:n
d spare parts | spare parts | E | - | part no*;part name;stock:n;supplier{Hartwig,Moreau}
m Your Bike Is Ready | Service
q bikes ready | Service
q low stock | Parts
q top riders | Club
a parts sync | Sync | Scheduled
a ready mailing | Mailings | Scheduled
j New Rider Path | Welcome | 1:Published,2:Draft
@ Tamarind Cooking School | 2026-10-13 | snake | tcs | student | students
d students | students | P | student id | student id*;email!:e;full name;level{basic,advanced,chef};vegetarian:b
d course bookings | course bookings | E | student id | booking id*;student id!;course;state{booked,waiting,dropped};starts on:d;price:m
d recipe downloads | recipe downloads | E | student id | download id*;student id!;recipe;downloaded on:d
d allergy notes | allergy notes | E | student id | note id*;student id!;allergy{nuts,milk,gluten};severe:b
m course reminder | service
t kitchen frame | frames
q waiting students | courses
q advanced audience | mailings
q recent downloads | recipes
a booking import | imports | Scheduled
a reminder run | mailings | Scheduled
j first lesson | welcome | 1:Published
@ Silverpine Ski Rental | 2026-12-02 | dated | SP | skier | skiers
d skier profiles | skiers | P | skier id | skier id*;email!:e;level{Blue,Red,Black};height cm:n;season pass:b
d rentals | rentals | E | skier id | rental id*;skier id!;item{Skis,Board,Boots};rented on:d;returned:b;fee:m
d lost items | lost items | E | skier id | item id*;skier id!;found in{Hall A,Hall B};reported on:d
d snow reports | snow reports | E | - | report id*;slope;depth cm:n;measured on:d
m Snow Alert | Alerts
q late returns | Service
q black level skiers | Sales
q deep snow | Alerts
a rental feed | Feeds | Scheduled
a snow alert send | Mailings | Paused
j Season Start | Seasons | 1:Draft
@ Hollyhock Pet Hotel | 2026-07-08 | camel | HP | owner | owners
d pet owners | owners | P | owner id | owner id*;email!:e;surname;city;prefers sms:b
d pets | pets | E | owner id | pet id*;owner id!;species{Dog,Cat,Rabbit};weight kg:n;vaccinated:b
d hotel stays | stays | E | owner id | stay id*;owner id!;room type{Garden,Quiet,Family};arrives on:d;nights:n;bill:m
d feeding plans | feeding plans | E | - | plan id*;species{Dog,Cat,Rabbit};meals:n
m Stay Confirmation | Service
b Paw Footer | Pieces
q cats arriving | Lists
q unvaccinated pets | Lists
q long stays | Sales
a stay import | Imports | Scheduled
a arrival mailing | Mailings | Scheduled
j Before The Stay | Trips | 1:Published
@ Marlowe Print Studio | 2026-03-11 | dotted | mp | client | clients
d clients | clients | P | client id | client id*;email!:e;company;branch{Hotel,School,Shop};active:b;since:d
d print jobs | print jobs | E | client id | job id*;client id!;paper{Matte,Gloss,Card};copies:n;due on:d;job state{New,Printing,Sent}
d proofs | proofs | E | client id | proof id*;client id!;approved:b;sent on:d
d invoices | invoices | E | client id | invoice id*;client id!;amount:m;issued on:d;paid:b
m Proof Ready | Service
q jobs due | Production
q open invoices | Finance
q school clients | Sales
a job sync | Sync | Scheduled
a proof mailing | Mailings | Scheduled
j Client Start | Welcome | 1:Stopped,2:Published
@ Oxbow Climbing Hall | 2026-09-16 | upper | OX | climber | climbers
d climber base | climbers | P | climber id | climber id*;email!:e;first name;grade{Green,Blue,Red};waiver signed:b;member until:d
d hall visits | hall visits | E | climber id | visit id*;climber id!;hall{Main,Boulder};visited on:d;minutes:n
d course signups | course signups | E | climber id | signup id*;climber id!;course{Intro,Lead,Rescue};signed up on:d;confirmed:b
d shoe hire | shoe hires | E | climber id | hire id*;climber id!;size:n;hired on:d;price:m
m Course Info | Courses
q expiring members | Club
q boulder regulars | Club
q unconfirmed signups | Courses
a visit load | Loads | Scheduled
a course mailing | Mailings | Paused
j Climber Welcome | Welcome | 1:Published`;
export const STEP_HELD = `
@ Pennyroyal Tea House | 2026-06-24 | pascal | PT | drinker | drinkers
d Tea Members | members | P | member id | member id*;email!:e;first name;favourite{Oolong,Assam,Mint};on the list:b
d Tasting Seats | tasting seats | E | member id | seat id*;member id!;evening:d;guests:n;status{Held,Free,Used}
d Tin Orders | tin orders | E | member id | order id*;member id!;size{Small,Large};placed on:d;total:m
m Tasting Invite | Evenings
q Mint Lovers | Lists
q Large Tin Buyers | Sales
a Tin Import | Imports | Scheduled
a Tasting Mailing | Mailings | Scheduled
j Tea Welcome | Welcome | 1:Published
@ Ravenscar Archery Club | 2026-02-18 | snake | rac | archer | archers
d archers | archers | P | archer id | archer id*;email!:e;surname;bow{longbow,recurve,compound};junior:b
d range bookings | range bookings | E | archer id | booking id*;archer id!;lane:n;shoots on:d;state{asked,fixed,void}
d arrow sales | arrow sales | E | archer id | sale id*;archer id!;arrows:n;sold on:d;paid:m
q junior archers | lists
q void bookings | lists
a booking load | loads | Scheduled
a range reminder | mailings | Paused
j archer start | welcome | 1:Published
@ Sundial Clock Repair | 2026-11-04 | upper | SC | keeper | keepers
d keeper list | keepers | P | keeper id | keeper id*;email!:e;town;clock type{Wall,Pocket,Tower};vip:b
d repairs | repairs | E | keeper id | repair id*;keeper id!;stage{Received,Open,Ready};received on:d;price:m
d spring stock | springs | E | - | spring id*;length mm:n;maker{Adler,Finch}
q ready repairs | Service
q tower clocks | Lists
a stock sync | Sync | Scheduled
a ready mailing | Mailings | Scheduled
j Keeper Welcome | Welcome | 1:Published`;
