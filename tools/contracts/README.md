# Contracts of the desktop bridge

`src-tauri/src/commands/registry.rs` lists every command of the page with its policies. This
generator reads that list and the Rust types of each command, and writes what the page knows about
them to `src/shared/api/generated`:

| File | What is in it |
| --- | --- |
| `policies.ts` | The name of every command, whether it is repeated, whether it may leave the active profile, what a lost session means for it |
| `commands.ts` | `CommandContracts`, the arguments and the result of every command |
| `types/**` | The types they use, one file for each Rust module or `.proto` file |
| `coverage.ts` | The commands whose arguments or results are still free JSON in Rust |

The files are checked in. Never change one by hand.

## When to run it

After a change of `registry.rs`, of a type a command takes or returns, or of a `.proto` file. The
Rust code of the messages in `common/src/proto` has to be generated before, because the contracts
are read from there.

```sh
yarn contracts                                inside a Kompress checkout, where the desktop is a submodule
yarn contracts --root ../other-checkout       with `common` and `kompress-app` somewhere else
```

It needs Node 22.6 or later and no packages. It reads text, compiles nothing and takes about a
second. `KOMPRESS_ROOT` does the same as `--root`, also for the tests:

```sh
yarn test:contracts
KOMPRESS_ROOT=../other-checkout yarn test:contracts
```

## When it stops

It never guesses. It stops and names the command when

- a 64-bit integer would cross as a JavaScript number. Put the message into `Wire`, or use the type
  of the identity from `common::domain`. Only a number that stays far below 2^53 whatever happens,
  such as a count of rows on a screen, goes into `ROUNDED_NUMBERS` of `outside.ts` with its reason.
- a type of another crate has no entry in `OUTSIDE`, or a type of ours reads or writes itself by
  hand and has none in `BY_HAND` or `WITH`. Look up how it crosses and add it there.
- a macro declares a type or a command. Add the macro to `macros.ts`.
- the registry names a command that is not there, or under another name than the page calls.

## A new command

1. Write the function with its real types. A message is `Wire<api::…>` in both ways, and the number of
   an enum in a type of ours is `Number<api::…>`. A change that is previewed first answers with
   `Reviewable`. An error of the server goes through `command_error`, a refusal of this app is a
   `CommandError::refusal` with its own `ErrorReason`, and the page asks `readCommandError` for it.
2. Add it to `registry.rs`. Without a policy it is never repeated, stays in the active and the shared
   profile, and a lost session is renewed first. `read` is only for a command that changes nothing.
   `any_profile` needs a comment why that is no way around the boundary.
3. Run `yarn contracts` and use `call` from `src/shared/api/transport.ts`.
