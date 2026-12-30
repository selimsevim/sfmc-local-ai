// Wordings for changes. {n} existing asset, {x} new name, {f} folder, {g} other folder, {l} list of fields, {s} part added to a name, {t} the word for the kind of asset.
// TRAIN is used for training, HELD only for development. Written without looking at the benchmark.
type L = [train: string, held: string]; const lines = (s: string) => s.trim().split("\n").map((x) => x.trim()).filter(Boolean), bank = (train: string, held: string) => ({ train: lines(train), held: lines(held) });
export const WORDS = {
copy_name: bank(`Copy {n} and call the copy {x}
Please make a copy of {n} named {x}
Duplicate {n}, name: {x}
clone {n} -> {x}
{n} -> {x}, same structure
Set up {x} with the same fields as {n}
Create a data extension {x} based on {n}
Build {x} the way {n} is built
{x} should look exactly like {n}, no data in it. Can you set that up?
I need {n} again, but as {x}
a second {n} please, named {x}
Give me an empty twin of {n} and name it {x}
Use {n} as the pattern for a new one: {x}
Take the columns of {n} and start {x} with them
We want to test on a copy. Clone {n} into {x}
could you replicate {n} for the pilot? call it {x}
{x}: same columns as {n}
make another one like {n}, title {x}
new DE {x}, copy the design from {n}
Reproduce {n} under the name {x}
start {x} from {n}
Model {x} on {n}, please
I'd like {x} to have what {n} has, minus the records
one more {n} for the other team, they want it called {x}
Do the same table as {n} once more; it should be named {x}
{n} works well. Set up an identical one called {x}
copy the structure only: {n} to {x}
Mirror {n} as {x}
can I get {x} as a blank version of {n}
Spin up {x} off the back of {n}
Kopiera {n} till {x}
Lag en kopi av {n} som heter {x}
Bitte {n} duplizieren und {x} nennen
Maak een kopie van {n} met de naam {x}`, `Have {x} created as a replica of {n}
I want the same as {n} but it must be called {x}
{n} once more as {x} please
Prepare {x}; its columns are those of {n}
we're splitting the list: make {x}, laid out like {n}
Reuse the layout of {n} for {x}`),
copy_plain: bank(`Copy {n}
duplicate {n} please
I need a copy of {n}
Can you clone {n} for me?
make me one more {n}
Create a blank duplicate of {n}
another {n}, without the rows
set up a sandbox version of {n}
could we have {n} twice?
I'd like a spare {n} to try things on
replicate the {n} data extension
give me an empty version of {n}, keep the original`, `Please produce a second {n}
a test edition of {n} would help me
let's have a backup structure of {n}`),
copy_folder: bank(`Copy {n} into {f} as {x}
Create a copy of {n} inside {f}, name {x}
Duplicate {n} to the folder {f} and call it {x}
{x} in {f}, same fields as {n}
Clone {n}, put the clone in {f}, it's called {x}
make {x} from {n} and file it under {f}
I want a twin of {n} in {f}. Name: {x}
set up {x} in the {f} folder using {n} as template
Use {n} as a blueprint for {x} and keep it in {f}
new table {x} like {n}, location {f}
for {f}: a copy of {n} called {x}
Reproduce {n} below {f} with the name {x}
{n} duplicated into {f}; new name {x}
The {f} team needs their own {n}, call it {x} and store it in {f}
Take {n} as the base, create {x}, folder {f}
Copy over the design of {n} to {f}, as {x}`, `Under {f} I'd like {x}, a replica of {n}
{x} goes in {f} and looks like {n}
Have {n} copied, the copy lives in {f} and is named {x}`),
copy_folder_only: bank(`Copy {n} into {f}
Put a copy of {n} in {f}
I need {n} in {f} as well, keep the first one
Duplicate {n} inside {f}
{f} should get its own {n} too
clone {n} to the {f} folder
place a duplicate of {n} under {f}
Have {n} in both places, so also in {f}
leave {n} where it is and make another in {f}
same {n}, but an extra one in {f}`, `an additional {n} for {f}, please
Store a second {n} in {f}`),
copy_same: bank(`Copy {n} in the same folder, name it {x}
duplicate {n} right where it is and call it {x}
{x}, next to {n}, same fields
Clone {n} as {x} and keep it in the same place
make {x} beside {n} with identical columns
Create {x} like {n}, in the folder {n} is in
same location, same structure as {n}, but named {x}
put {x} in the original folder, copied from {n}
I want {x} alongside {n}, built the same way
Copy {n}. Same place. New name {x}.
copy {n} there again as {x}, don't change the folder
Leave the copy of {n} in its folder; it is named {x}`, `{x} should sit with {n} and have its structure
Duplicate {n} on the spot under the name {x}`),
copy_suffix: bank(`Copy {n} and add {s} to the name
duplicate {n}, same name plus {s}
clone {n} with {s} at the end
{n} again, only with {s} stuck on the end
make a copy of {n}, suffix {s}
Copy {n} in the same folder and append {s}
take {n}, copy it, the name gets {s} behind it
I want {n}{s}, built like {n}
the copy of {n} is called the same with {s} after it
Replicate {n} under its own name ending in {s}
copy {n}, extend the name by {s}
Same as {n} please, name + {s}`, `Copy {n}; tack {s} onto its name
one more {n}, put {s} after the name`),
copy_prefix: bank(`Copy {n} and put {s} in front of the name
duplicate {n}, prefix {s}
clone {n}, the name starts with {s} and then the old name
make a copy of {n} with {s} before the name
{n} again but with {s} ahead of it
the duplicate of {n} should begin with {s}
Copy {n}, same name, only {s} at the start`, `A second {n}, {s} goes before its name`),
create_fields: bank(`Create a data extension called {x} with the fields {l}
Set up {x} with {l}
New DE {x}: {l}
I need a table {x}. Columns: {l}
{x} ({l})
build a data extension for the new project, {x}, containing {l}
We have to keep track of something new. Make {x} with {l}
Please prepare a place for these values: {l}. Name it {x}
data extension {x}, fields {l}
Let's start a new DE. Name: {x}. Fields: {l}.
could you make {x}? It should hold {l}
start a table with {l} and title it {x}
{l} - put these columns in a new DE named {x}
I want to collect {l}. The data extension is called {x}
add a new data extension {x} having {l}
Our partner will send us {l}. We need {x} for that
make {x}, three things in it: {l}
Generate {x} with columns {l}
open a new data extension by the name of {x}, with {l}
A DE that stores {l}, please. {x} is a good name
Skapa en ny data extension {x} med fälten {l}
Bitte eine neue Data Extension {x} mit {l} anlegen`, `Have a fresh table {x} ready with {l}
{x} is the name, {l} are the columns, please create it
We are missing a DE for this: {l}. Call it {x}
get {x} going, columns {l}`),
create_fields_folder: bank(`Create {x} in {f} with the fields {l}
New data extension {x} under {f}: {l}
{x} in {f}, columns {l}
Set up a DE in the folder {f}. Name {x}, fields {l}
in {f} we need {x} with {l}
make a table {x} ({l}) and save it to {f}
Put a new DE {x} into {f}. It has {l}
Folder {f}: add data extension {x}, fields {l}
I want {l} in a table named {x}, stored under {f}
build {x} for {f}, containing {l}
Start {x} with {l}. It belongs in {f}
DE name {x}; folder {f}; fields {l}`, `{f} needs a new table {x}: {l}
With {l} as columns, create {x} below {f}`),
create_plain: bank(`Create a data extension called {x}
new DE {x}
Set up an empty table named {x}
I need a fresh data extension, {x}
make {x}, a data extension. I'll add the fields myself
start a blank DE and call it {x}
Please create a new data extension
can you make me a new table?
We need a new data extension {x} for next week
open an empty DE, title {x}
I want to make a data extension
{x} as a brand new data extension, thanks`, `Get me a blank data extension {x}
Prepare an empty DE by the name {x}`),
create_folder: bank(`Make a folder called {x}
Create a new folder {x}
new folder: {x}
I need a folder {x} for the project
set up a data extension folder named {x}
add a folder {x}
We want to tidy up. Create the folder {x}
could you open a folder with the name {x}?
a folder {x}, please
start a new folder and call it {x}`, `Have a folder {x} added
Please prepare a folder, {x}`),
create_folder_in: bank(`Make a folder {x} inside {f}
Create a subfolder {x} under {f}
new folder {x} in {f}
{f} needs a folder {x}
add {x} as a folder below {f}
Within {f}, open a folder called {x}
I want to split {f}. Make the subfolder {x} there
put a new folder {x} into {f}
folder {x}, parent {f}
Create the folder {x}. It goes in {f}`, `A subfolder of {f} by the name {x}, please
Give {f} another folder: {x}`),
create_query: bank(`Create a query {x} that writes to {n}
New SQL query {x}, target {n}
I need a query called {x}. The result goes into {n}
set up the query activity {x} with {n} as its target
make a SQL query {x} filling {n}
build query {x} -> {n}
add a query named {x}, output {n}
Prepare {x}, an SQL query whose target is {n}`, `A new query activity, {x}, for loading {n}
Write a query {x}, destination table {n}`),
create_query_sql: bank(`Create the query {x} from this: {sql}
save this as a query called {x}: {sql}
new query {x}, target {n}: {sql}
make a query activity {x} with this SQL that writes to {n} {sql}
{sql} please create a query {x} with it
Turn this into the query {x}, results in {n}: {sql}`, `Store this SQL as the query {x}, target {n}: {sql}`),
create_automation: bank(`Create an automation {x} that runs {q}
new automation {x} with {q}
Set up {x}, an automation. Steps: {q}
I want {q} to run automatically. Automation name {x}
put {q} into a new automation called {x}
build an automation for {q} and name it {x}
{x}: automation, runs {q}
make {q} part of a new automation {x}
Combine {q} in an automation named {x}
an automation called {x} should take care of {q}`, `Have a new automation {x} execute {q}
We need {q} automated under the name {x}`),
delete: bank(`Delete {n}
Remove {n}
delete the {t} {n}
Please get rid of {n}
{n} can go
drop {n}
We don't use {n} any more, please delete it
scrap {n}
{n} is obsolete, take it away
throw {n} out
trash {n}
I want {n} gone
ditch {n}
nobody needs {n}, bin the whole thing
erase the {t} {n} completely
{n} was only a test. Clean it away
discard {n}
kill off {n}
{n} has done its job and may be removed
Could you delete the {t} called {n}?
please remove the {t} {n} from the account
bye bye {n}
{n} is a leftover, delete
nuke {n}
Dispose of {n}, the project ended
Retire {n} for good, delete it
{n}: delete
wipe out the {t} {n} itself, not only what's in it
Ta bort {n}
Slett {n}
{n} bitte löschen
Verwijder {n}`, `We can do without {n}, take it out of the account
{n} should no longer exist
Please have {n} removed
chuck {n}
{n} is superfluous now, away with it`),
move: bank(`Move {n} to {f}
Put {n} in {f}
{n} belongs in {f}
put {n} into the folder {f}
drag {n} over to {f}
Could you place {n} under {f}?
shift {n} into {f}
{n} is in the wrong folder, it should be in {f}
transfer {n} to {f}
file {n} under {f}
I'd rather have {n} in {f}
relocate {n} to the {f} folder
From now on {n} lives in {f}
get {n} out of its folder and into {f}
tuck {n} away in {f}
change the folder of {n} to {f}
Flytta {n} till {f}
Verschiebe {n} nach {f}`, `{n} has to go under {f}
Please store {n} in {f} instead
bring {n} to {f}`),
rename: bank(`Rename {n} to {x}
Change the name of {n} to {x}
call {n} {x} instead
{n} needs a better name: {x}
give {n} the name {x}
{n} is misspelled, make it {x}
the new title of {n} is {x}
relabel {n} as {x}
{n} gets renamed, it becomes {x}
We agreed on {x} as the name for {n}, please update it
Can {n} be named {x}?
Name {n} differently, {x} is better
Döp om {n} till {x}
Benenne {n} in {x} um`, `{n} will be known as {x}, please adjust
Swap the name {n} for {x}`),
edit_field: bank(`Add a field {e} to {n}
{n} needs a column {e}
Put an extra field {e} in {n}
insert the column {e} into {n}
Extend {n} with {e}
{e} is missing in {n}, please add that column
Remove the field {e} from {n}
drop column {e} in {n}
delete {e} from {n}, the column I mean
make {e} longer in {n}
{e} must be required in {n}
make the field {e} optional in {n}
Turn {e} in {n} into a number
change the type of {e} in {n}
Rename the column {e} in {n}
set {e} as primary key of {n}
{n}: the field {e} should allow empty values`, `Give {n} one more column, {e}
{e} should be mandatory in {n}
Take the column {e} out of {n}`),
edit_other: bank(`Change the retention of {de} to 30 days
make {de} sendable
Update the subject line of {mail}
fix the wording in {mail}
Edit the SQL of {query}
let {query} write somewhere else
swap the picture in {block}
{mail} has a wrong link, correct it
Run {auto} at 6 in the morning instead of 5
add {query} to {auto}
change the wait step in {jour}
take the second step out of {auto}
rewrite {query} so that it is faster
switch {query} from overwrite to append
Edit {tmpl}, the footer is outdated`, `Adjust the schedule of {auto}
Set {de} to keep data for a year
Improve the text of {mail}`),
rows: bank(`Empty {de}
clear out {de}, but keep the table
delete all rows in {de}
Remove every record from {de}
Delete the rows in {de} older than a year
add a row to {de}
Insert test@sample.example into {de}
put these three people in {de}
Set {field} to 5 for everyone in {de}
Update {field} in {de} for number 20418
Delete the duplicates in {de}
throw the entries of last year out of {de}
flush {de} before the next load
correct the {field} of number 771 in {de}
import my file into {de}
Fill {de} with the data from {de2}
copy the rows from {de2} to {de}
Move all records of {de2} into {de}
Take number 4417 out of {de}
delete the content of {de}, not {de} itself
{de} should be blank again, columns stay
get rid of the rows without {field} in {de}`, `Load yesterday's file into {de}
{de} has old records, clean them up
Change {field} to no for number 3305 in {de}
make {de} empty`),
run: bank(`Run {r}
Start {r} now
execute {r}
Kick off {r}
trigger {r} please
Can you run {r} once?
let {r} run right away
{r} has to run again
launch {r} for me
I need {r} to run before lunch, start it
fire {r}
do a manual run of {r}`, `Set {r} going now
Please have {r} run one more time`),
activate: bank(`Activate {jour}
Publish {jour}
turn {jour} on
make {jour} live
{jour} can go live today
Resume {auto}
put {auto} back on schedule
switch {auto} on again
{jour} is ready, publish it
unpause {auto}
let {jour} start taking people in`, `Get {jour} live
Reactivate {auto}`),
pause: bank(`Pause {o}
Stop {o}
put {o} on hold
switch {o} off for now
halt {o} until Monday
{o} must not run this week
turn off {o}
Suspend {o}
hold {o}, there's a mistake in it
take {o} offline`, `Freeze {o} for the moment
Please deactivate {o}`),
send: bank(`Send {mail} to everyone in {de}
mail {mail} to {de} today
Send {mail} at 4 pm
{mail} goes out tomorrow morning, please schedule the send
send me a test of {mail}
Shoot {mail} out to our {persons}
deliver {mail} to {de}
Resend {mail} to those who missed it
plan the sending of {mail} for Friday`, `Get {mail} out to {de}
Email {mail} to all {persons} tonight`),
create_other: bank(`journey|Build a journey for new {persons}
journey|create a journey called {x}
journey|I want a new journey {x} that starts from {de}
email|Create an email {x}
email|write a new email about our summer offer
email|draft a newsletter for the {persons}
email|new email {x} based on {tmpl}
content_block|make a content block {x}
template|Create an email template named {x}
filtered_data_extension|Create a filtered data extension from {de}
filtered_data_extension|filter {de} into a new DE {x}
filtered_data_extension|I need a filtered DE {x} on top of {de}`, `journey|Design a journey {x} for the {persons}
email|Put together an email {x}
filtered_data_extension|Make {x} a filtered DE of {de}`),
copy_other: bank(`Duplicate {o}
copy {o} and call it {x}
Clone {o} as {x}
I need a copy of {o}
make another {o}, named {x}
a second version of {o}, please`, `Create {x} as a copy of {o}
replicate {o}`),
// lookups that stand close to changes, or were thin
where: bank(`Where is {n}?
where can I find {n}
Which folder is {n} in?
what folder holds {n}
Where did we file {n}?
{n}: which folder?
in what place is {n} stored
Do you know where {n} sits?
Location of {n}?
I can't find {n}, where is it
where does {n} live
Var ligger {n}?
Wo liegt {n}?`, `Tell me the folder of {n}
Where have we put {n}
whereabouts is {n}`),
inside: bank(`What is in {f}?
show me the folder {f}
What do we keep in {f}?
open {f} and list what's there
contents of {f}
which data extensions are in {f}
is there anything in {f}?
list {f}`, `Let me see what {f} contains
everything stored in {f}`),
newest: bank(`latest one in {de}
What is the newest record in {de}?
last entry of {de}
show the most recent row in {de}
Show me the first record ever in {de}
the oldest row of {de}
which came in last in {de}?`, `Give me the freshest record of {de}
what was the latest addition to {de}`),
live: bank(`Show the steps of the live version of {jour}
What happens in the published version of {jour}?
steps of {jour} as it runs today
the active version of {jour}, what does it do step by step
Which steps does the newest version of {jour} have?
take me through the latest version of {jour}
steps in the current live {jour}`, `Walk me through the version of {jour} that is live
What are the steps in the newest {jour}?`),
search: bank(`any data extensions about {w}?
Do we have something on {w}? A data extension I mean
look for data extensions with {w} in the name
is there a DE for {w}
find the {w} tables
what do we have for {w} in data extensions
search data extensions: {w}
which data extensions deal with {w}?`, `Data extensions to do with {w}?
Got a table for {w}?`),
structure: bank(`What fields does {n} have?
show the columns of {n}
Which columns are in {n}
is {n} sendable?
what's the primary key of {n}
how long is data kept in {n}
which fields are required in {n}?
types of the fields in {n}`, `Tell me the fields of {n}
Primary key in {n}?`),
count: bank(`How many rows are in {n}?
size of {n}
count {n}
number of records in {n}
How much is in {n}?`, `Row count of {n}
How many entries does {n} hold?`),
};
export const NAMES = ["Autumn Pilot", "Beta_List", "pilot_group", "NEW_ENTRIES", "Partner Feed", "Spring_Check", "TrialRun", "Region_West", "Vendor Contacts", "check_in_log", "FollowUpList", "Loan Desk 2", "X_Staging", "Phase Two", "backup_plan", "TEAM_B_DATA", "Night Shift", "Visitor.Notes", "Feedback2027", "pre_launch", "Regional-Import", "QA List", "One Time Load", "Donor_Calls", "Coupon Codes", "Machine Park", "ROOM_PLAN", "Survey Round 3", "Second Wave", "lab_results_b", "Volunteer Hours", "Shift-Swap", "KeyHolders", "Van Routes", "Bad_Addresses", "Locker Numbers", "WINTER_POOL", "Meal Choices", "badge_scans", "Course Waitlist"];
export const HELD_NAMES = ["Rainy Day List", "alt_version", "TOOL_LOAN", "Guest Speakers", "RoundRobin", "Fresh Start", "bus_passes", "Quiz Night", "Studio-Keys", "Leftover Stock"];
export const FIELDS = ["BadgeNo", "Email", "StartDate", "Street", "Score", "Language", "Consent", "Amount", "EndDate", "Phone", "FirstName", "Comment", "Branch", "Colour", "Size", "Status", "CreatedAt", "Country", "PostCode", "Rating", "Age", "Source", "Room", "Weight", "locker_code", "is_member", "shoe_size", "last_seen", "order_ref", "Birthday"];
export const FOLDERS = ["Workbench", "Old Material", "Finance Data", "Regional", "Partners", "In Progress", "Quarter Three", "Ready To Use", "Do Not Touch", "Team Blue", "Imports 2026", "Long Term", "Playground", "Shared Lists", "Projects", "Handover", "Sales Region East", "Backups", "Drafts", "Yearly"];
