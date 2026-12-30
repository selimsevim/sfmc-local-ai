// Wordings for round 3: pieces that are put together, and whole sentences. [training, development only]. Written without the benchmark or the independent test.
const L = (s: string) => s.trim().split("\n").map((x) => x.trim()).filter(Boolean), B = (train: string, held: string): Record<"train" | "held", string[]> => ({ train: L(train), held: L(held) });
/** {n} what is copied */
export const COPY = B(`copy {n}
duplicate {n}
clone {n}
make a copy of {n}
I need a copy of {n}
please copy {n}
can you duplicate {n}
take {n} and copy it
replicate {n}
create a duplicate of {n}
back up {n}
I want {n} once more
make a second {n}
create a new DE from {n}
do a copy of {n}
set up a clone of {n}
we need {n} twice
copy the data extension {n}
copy DE {n}
kopier {n}
kopiera {n}`, `prepare a duplicate of {n}
a copy of {n} please
could {n} be cloned
build a second edition of {n}`);
export const NAMED = B(`call it {x}
name it {x}
as {x}
named {x}
the new name is {x}
the copy should be called {x}
and rename it {x}
new name: {x}
with the name {x}
it will be {x}
rename it to {x}`, `title {x}
{x} is what we call the copy`);
export const ENDING = B(`with {s} at the end
new name ends in {s}
add {s} to the name
name ends with {s}
same name + {s}
and put {s} behind the name
its name plus {s}
with {s} added to its name
same name but with {s}
append {s}
suffix {s}`, `{s} goes on the end of the name
keep the name and attach {s}`);
export const SAMEPLACE = B(`in the same folder
in that same folder
stay in its folder
same folder
keep it in the same folder
in the folder where it is now
next to the original
same location
where the original sits
i samme mappe`, `beside the first one
folder stays the same`);
export const INFOLDER = B(`in {f}
in the folder {f}
into {f}
under {f}
put it in {f}
store it in the {f} folder
folder {f}
it goes to {f}`, `have it live in {f}
location: {f}`);
export const ROWS = B(`with all rows
holding every row
including the data
including all data
data too
rows included
and all the records
with everything that is in it
with its contents
with the rows
and bring the rows along
and fill it with the same rows
with data
plus all its rows
not only the fields, the rows as well
the records have to come too
a full copy, data and all
structure and data
all entries should be in the copy as well
med alle rader`, `and the content comes along
its rows need to be in there too
fields plus records`);
export const NOROWS = B(`without the rows
empty
no data
only the structure
just the fields
without data
no rows needed
leave the rows out`, `blank, no records
minus the content`);
export const EXTRA = B(`with an extra field {e}
plus a field {e}
and add a column {e}
with {e} as an additional field
but with one more field, {e}
and it also needs {e}
extended with {e}`, `{e} comes on top as a new column
include a new field {e}`);
/** All rows of {a} into the existing {b}: a query. */
export const FILL = B(`copy all rows from {a} to {b}
make a query that copies everything from {a} to {b}
move the rows of {a} into {b}
create a query to get all records from {a} into {b}
every row in {a} goes to {b}
fill {b} with the rows of {a}
{b} should have everything that is in {a}
put all records of {a} in {b}
I want the data of {a} in {b}
load {a} into {b}
write a query, source {a}, target {b}
query: all of {a} -> {b}
take everything from {a} and write it to {b}
transfer all data from {a} to {b}
bring the contents of {a} over to {b}
select everything from {a} into {b}
the rows in {a} are needed in {b} too
new query that reads {a} and writes {b}
{a} to {b}, all rows
sql query for copying {a} to {b}
I need a query which takes {a} and saves it in {b}
populate {b} from {a}
all entries of {a} should land in {b}
a simple select all from {a}, target {b}
hent alle rader fra {a} til {b}
alle Zeilen aus {a} nach {b}`, `{b} gets filled from {a}, build the query
have every row of {a} written into {b}
push what's in {a} to {b}
query with {a} as the input and {b} as the output`);
/** All rows of {a} into something new. */
export const INTONEW = B(`copy all rows from {a} into a new DE {x}
copy {a} with data into a new data extension called {x}
put everything from {a} in a new table {x}
I want all records of {a} in a new DE, {x}
move all of {a} over to a new data extension named {x}
new DE {x} with the same fields and rows as {a}
make {x}, it should contain what {a} contains, rows and all
the rows of {a} in a brand new DE, {x}`, `a new table {x} holding every record of {a}
{x}: new, same columns and same records as {a}`);
export const COPYQUERY = B(`copy the query {q}
duplicate the query {q}
clone query {q}
make a copy of the query {q}
I need the query {q} again
same query as {q}
make another query like {q}
duplicate {q}
copy {q}
take the SQL of {q} for a new query
a second {q}
use {q} as the basis for a new query
reuse the sql from {q} in a new query`, `replicate the query {q}
a twin of the query {q}`);
export const NEWTARGET = B(`but let it write to {b}
with {b} as target
target {b}
writing into {b}
but the results go to {b}
only the target changes, it is {b}
and point it at {b}
different target: {b}`, `output in {b} instead
its rows end up in {b}`);
/** {a} read, {c} which rows */
export const QUERY = B(`create a query on {a} {c}
make a query that takes the rows from {a} {c}
new query from {a} {c}
I need a query for {a} {c}
a query that selects {a} {c}
set up a query reading {a} {c}
build me a query over {a} {c}
write a query on {a} {c}
sql query, source {a}, {c}
query {a} {c}`, `prepare a query for {a} {c}
one query, it reads {a} {c}`);
export const INTO = B(`into {b}
and write them to {b}
target {b}
that fills {b}
and save it in {b}
results in {b}
output {b}
and put them in {b}`, `the outcome lands in {b}
destination {b}`);
export const HOW: Record<string, Record<"train" | "held", string[]>> = {
  overwrite: B(`overwrite what is there
replace the old rows
overwrite the target
clear the old rows first
it should replace everything in there
update type overwrite
start fresh every time`, `the earlier rows can go each time
full replacement`),
  append: B(`append
keep the old rows and add these
just add them to what is there
append to the existing rows
update type append
don't remove what is already in it, add`, `stack them on top of the present rows
only adding`),
  update: B(`update the rows that exist and add the new ones
upsert
add and update
update type update
change existing ones, add missing ones`, `refresh known rows, insert unknown ones`),
};
export const JOIN = [", ", ", ", " ", " ", ". ", " and ", " - "];
/** Whole requests without names. k = how many, {k} the number in words. The label is built from the numbers. */
export const BARE = B(`create an automation with {k} queries and {k} target data extensions
I need an automation that has {k} queries, each with its own target DE
set up {k} data extensions, {k} queries that fill them and one automation for it all
automation with {k} queries + {k} targets
build {k} queries with {k} new target data extensions and put the queries in an automation
can you make me an automation? it should have {k} queries and every query needs a new target DE
{k} queries, {k} target DEs, 1 automation please
we want an automation running {k} queries, the target data extensions don't exist yet
new automation, {k} queries in it, a separate new data extension for each query
make {k} target DEs, then {k} queries, then the automation that runs them
lag en automation med {k} queries og {k} target DEs`, `please prepare {k} queries, a fresh target table for each, and an automation around them
an automation containing {k} queries; every one of them gets a new DE to write to`);
export const BARE2 = B(`create an automation with {k} queries
I need an automation and {k} new queries for it
an automation that runs {k} new queries, the targets come later
make {k} queries and one automation which runs them
{k} queries in an automation`, `set me up with {k} queries and an automation for them`);
export const BARE1 = B(`create {k} queries with {k} target data extensions
{k} new queries, each with a new target DE
I need {k} target data extensions and a query for every one
make {k} data extensions and {k} queries that write to them`, `{k} queries please, all with a fresh target table of their own`);
export const RUN = B(`and run it
then run it once
and start it right away
run it when it is ready`, `and kick it off afterwards`);
export const SWITCHON = B(`and schedule it every morning
schedule it daily at 6
and let it run every night
it should run every monday`, `it has to go every hour`);
/** After something was made. {F} the original, {M} the new one. what: whose, call */
export const AFTER: [side: "train" | "held", text: string, what: string][] = ([
  ["train", `the old one's rows belong in the duplicate as well
move the data of the original over
fill the copy with the rows of the original
now a query, original in, copy out
copy the rows as well
the records should be in the new one too
create a query to bring the data over
put everything from the original into the copy
now the data please
and all the rows from the old one
load the duplicate from its original
the new one is empty, fill it from the original
I need the rows in there too
transfer the rows from the first one to the new one`, "fill"], ["held", `the copy needs the same rows as the original
bring across what the old one contains`, "fill"],
  ["train", `delete the copy
delete the new one again
remove the one we just made
get rid of the copy
I don't need the new one, delete it`, "delete made"], ["held", `scrap the duplicate`, "delete made"],
  ["train", `delete the old one
remove the original
the original can go, delete it
now delete the old DE`, "delete from"], ["held", `we can drop the first one now`, "delete from"],
  ["train", `how many rows does the original have
how many rows are in the old one
count the rows of the original`, "count from"], ["held", `size of the old one?`, "count from"],
  ["train", `how many rows does the copy have
is the new one empty? count it
row count of the new DE`, "count made"], ["held", `number of records in the duplicate`, "count made"],
  ["train", `what fields does the copy have
show the columns of the new one
which fields are in the copied DE`, "fields made"], ["held", `list the new one's fields`, "fields made"],
  ["train", `show me 5 rows of the old one
5 rows from the original please`, "read from"], ["held", `let me see 5 rows in the first one`, "read from"],
  ["train", `rename the new one to {x}
the copy should be called {x}
call the new one {x} instead`, "rename made"], ["held", `{x} is a better name for the copy`, "rename made"],
  ["train", `copy it again as {x}
one more copy of the original, called {x}
another one like the old one, name {x}`, "copy from"], ["held", `the original once more, as {x}`, "copy from"],
  ["train", `add a field {e} to the copy
the new one also needs {e}`, "edit made"], ["held", `{e} is missing in the duplicate, add it`, "edit made"],
  ["train", `make a query that fills the new one from {a}
fill the new DE with the rows of {a}
{a} should go into the new one, make a query`, "other"], ["held", `a query from {a} into the copy`, "other"],
] as [string, string, string][]).flatMap(([side, t, what]) => L(t).map((x) => [side as "train" | "held", x, what] as [("train" | "held"), string, string]));
/** After a query was made */
export const AFTERQUERY: ["train" | "held", string, string][] = ([
  ["train", `now an automation for it
put it in an automation
create an automation that runs this query
make an automation with that query
and an automation for the query
wrap it in an automation please`, "auto"], ["held", `it needs an automation around it`, "auto"],
  ["train", `create an automation called {x} for it
automation {x}, it runs the query we just made`, "auto named"], ["held", `build {x}, an automation with only this query`, "auto named"],
  ["train", `an automation with this query and {q}
put it in an automation together with {q}, the new one first`, "auto two"], ["held", `automation for the new query followed by {q}`, "auto two"],
  ["train", `delete that query again
remove the query we just made`, "delete"], ["held", `take the new query away again`, "delete"],
  ["train", `show me its sql
what is the SQL of the new query`, "sql"], ["held", `print the sql of that query`, "sql"],
  ["train", `copy the query as {x}
same query again, name {x}`, "copy"], ["held", `duplicate this query under {x}`, "copy"],
] as [string, string, string][]).flatMap(([side, t, what]) => L(t).map((x) => [side as "train" | "held", x, what] as [("train" | "held"), string, string]));
