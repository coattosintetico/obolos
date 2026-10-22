# Issues

## Expense data to fix by hand (in the vault)

Found by `make check`; the dashboard skips the unparseable lines and lists them at the bottom.

- `2024-10.csv.md` line 10: category `caprichos` (should be `caprixos`).
- `2024-10.csv.md` lines 12 and 36: category `manutencion al empleado` (missing accent: `manutención al empleado`).
- `2025-04.csv.md` line 20: category `cucuculta` (should be `cucucultura`).
- `2025-04.csv.md` line 46: `rosa para cañadas,3.0,45,regalos` — day 45.
- `2025-06.csv.md` line 104: `trenes del aeropuerto a keli arturo,5.88,37,viajes,extra` — day 37.
- `2025-09.csv.md` line 15: `--->   mochila amazon,,6,caprixos` — no amount.
- `2026-10.csv.md`: missing trailing newline (the next line appended on the phone would merge into the last row).

## Extras need a better treatment

Extras currently just reduce the month's daily allowance. The user wants to revisit this (a yearly fund was tried
and removed). Discuss before implementing anything.
