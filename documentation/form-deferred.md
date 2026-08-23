# @ryegaspar/wirevue — deferred form work

Work on the form module that has been considered, decided against **for now**, and taken off the
backlog. Each entry names the condition that would bring it back.

**Nothing here is scheduled, and nothing here is a gap to be filled on sight.** An item is on this
page because it was weighed and deferred, not because it was missed. `documentation/todo.md` stays
authoritative for what is actually open; this page exists so a deferred decision does not get
re-proposed every time someone reads the backlog.

## Replacing the bare `console.error`

**Deferred. The trigger is the day the consuming application installs an error reporter** —
Sentry, Bugsnag, a `app.config.errorHandler`, anything with somewhere for a fault to go. Until
then the console is the only destination there is, and it is where a developer is already looking.

### What the code does today

`src/form/Form.ts` writes to the console at two points, and both are deliberate:

- `settle()` — a submit failed and no `onFailure` handler was attached, so nothing is watching it.
- `run()` — a handler the call site chained onto a submit threw, and the chain carried on without
  it.

Neither can be rethrown. Both are reached from a promise nothing holds, so a throw would surface
as an unhandled rejection naming this package rather than the code at fault. Reporting them is the
only alternative to losing them.

### What was tried, and why it came back out

A `setFormErrorHandler(handler | null)` hook, module-level, routing both faults through one
`report()` with an event of `{ kind, message, cause }` — `kind` being `'unwatched-failure'` or
`'handler-threw'`. It worked, with six tests, and it was reverted.

It fails the rule this package is built on: surface nobody calls does not get built. The one
consumer has no error reporter of any kind, so nothing would have installed the handler. Shipping
it would have frozen an event shape and two `kind` strings that no real reporter had ever pushed
back on, for a call site that does not exist.

### What the attempt established, and is worth keeping

**A build-mode check is not a workable substitute for the hook here.** The obvious alternative —
log only outside production — reads `process.env.NODE_ENV`, which bundlers replace *textually* at
build time. This package defines nothing at build time of its own, so the check resolves
differently depending on who compiles it, and in an unbundled browser ESM import there is no
`process` to read at all. So the choice is not "hook or dev check". It is "hook, or leave it as
it is".

**A hook belongs at module level, not in `FormOptions`.** Where an application sends its errors is
one decision for the application, not one every `useForm` call repeats. `FormRequest.inert()` is
static besides, with no form instance to read a per-form option from.

**The console default is the shape to keep either way.** `console.error(message, cause)`, two
arguments rather than an interpolated string, so a console keeps the cause inspectable.

### When it comes back

Build it against the reporter that is actually installed, and let that reporter's API decide the
event shape rather than guessing it. The change is additive in every direction: the two call sites
are already the only two, and adding an export breaks nothing.
