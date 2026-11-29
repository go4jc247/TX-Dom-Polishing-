# tx-dom: architecture

The module map. Agents read this before adding code, and put new code where it says.
Keep it current: update it in the same change that adds, moves or removes a module.

## Modules

| Module | Its one job | May depend on |
|---|---|---|
| `assets/` | (describe) | (list) |

## Rules for this project

- UI, logic and I/O stay in separate modules.
