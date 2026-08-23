# @ryegaspar/wirevue — migration

Moving the escort app off its own `resources/js/Helpers/Form.ts` and onto `@ryegaspar/wirevue/form`.

**Deferred. Nothing here is scheduled.** The package side is ready — the bug list is clear, the
breaking API changes have landed, and `npm run build` produces a `dist/` that resolves and
typechecks from a consumer package outside this repo. What remains is work *in the app*, and it
waits until there is a reason to do it.

`documentation/todo.md` stays authoritative for the package itself: the settled architecture
decisions, the landed bugs, and the additive work still open. Everything below concerns the app.

## Why the package side is already frozen

There is one consumer, so every rename or behaviour change costs a sweep through its call sites.
That is why the breaking changes were front-loaded rather than left until after the switch — they
all land in one pass, and the sweep only has to happen once.

Done, and each of them was a reason to wait:

- The `Errors` dual-storage collapse, which took the empty-field-bag edge with it.
- `FormRequest.inert()`, which settled the duplicate-submit rule with it.
- The `is_dirty` → `isDirty` rename.
- `get`/`delete` moving to `params` — breaking on paper only; see below.

Everything still open in `todo.md` is additive, so none of it blocks this and none of it changes
what the sweep touches.

## The two steps, in this order

1. **Install alongside, import once.** Add the package to the app as a `file:` dependency
   *alongside* its existing helper, and import it in one throwaway spot. Move no call sites. The
   linked-consumer check already covers resolution, types and the ESM build under plain `node`,
   so what this step adds is the app's own bundler and TypeScript config — which is where a
   remaining `exports`-map problem would surface, and much better there than mid-sweep.
2. **Sweep and delete.** Move the call sites over and delete `resources/js/Helpers/Form.ts`. The
   only rename to apply is `is_dirty` → `isDirty`, 15 sites.

## What the sweep actually touches

**One rename, and that is all.** `is_dirty` → `isDirty`, 15 sites.

Nothing else moves:

- The `Errors` storage collapse kept the representation the call sites already used —
  `form.errors.email` reads the same way it always did.
- The `inert()` change alters only what a *dropped* submit's handle does, not when one is
  dropped.
- `get`/`delete` sending `{ params }` sweeps nothing.

~~Watch on the way over: `get()` and `delete()` have never actually sent their payload, so fixing
that bug means those requests start carrying data the server has never received.~~ **Checked, and
there is nothing to watch:** the app calls `post` (25), `put` (22) and `patch` (3) and never calls
`form.get()` or `form.delete()` at all, across all four form variables (`form`, `approveForm`,
`rejectForm`, `reviewForm`). No route starts receiving anything. The ~55 direct `axios.delete`
calls elsewhere do not go through the helper and are unaffected.

## Worth knowing before the sweep

**Where a dropped submit lands.** The app's `onFailure` handlers overwhelmingly emit a message
and close their modal, and its nine `onFinally` handlers are captcha-token resets and password
clearing. That is why a dropped submit runs `onFinally` and no outcome handler — the cleanup a
call site pairs with the attempt it just made, without a spurious error toast for a request that
was never sent.

**`bootstrap.js` keeps working.** It registers the 401/419 reload on the global axios instance,
and covers form submits today only because the helper imports that same instance. The package
submits on the consumer's default instance for exactly that reason, so the coverage survives the
switch untouched. Its global `X-Requested-With` line stays needed regardless — for `useDatatable`
and the ~55 direct `axios.delete` call sites.

## An app-side bug that will look like a package regression

**`InputNumber` only writes its model on blur.** PrimeVue 5 routes typing through `updateValue` →
`handleOnInput`, which emits an `input` event and nothing else; `update:modelValue` is emitted
from `writeValue`, reached only from blur, Tab/Enter, Home/End, the clear button and the spinners
(`primevue/inputnumber/index.mjs`, `@primevue/core/baseeditableholder`). So `v-model` on one of
these leaves the field — and therefore `isDirty`, and therefore a Save button bound to it — stale
until focus leaves.

This predates the package and is unaffected by it, but it will surface the moment the app starts
consuming `@ryegaspar/wirevue`, so record it before the sweep rather than debugging it during one.

`InputText` and `Textarea` both write on every keystroke, so only the 16 `<InputNumber>` call
sites are affected. Ten of those sit behind a dirtiness-gated button: `TransferModal`,
`SettleBookingModal`, `TransactionModal`, `UpdateBookingStatusModal` (one each), `RateModal`
(three), and `Escort/Profile` — one directly, two more through the `StatisticsFields` group it
renders, both gated by its `canSubmit` computed. The rest sit on forms that gate on `processing`
only, or on filters.

Fix at the call site with `@input="form.field = $event.value"`; check the caret does not jump on
the ones that format.

## Porting fixes back, if the migration keeps waiting

`src/form/Form.ts` and `src/form/Errors.ts` began as verbatim copies of the app's
`resources/js/Helpers/` and have since diverged — the ten bug fixes landed here and not there.
Every day the app keeps its own copy is a day it runs without them. The `reset()` aliasing bug
(`Pages/Public/ModelSignup.vue`) and the permanently-dirty `Date` fields (`TransferModal.vue`,
`TransactionModal.vue`) are the two with named victims in the app today.

Porting them back individually is the alternative to migrating, not a step toward it — the
sweep above is cheaper than doing it twice.
