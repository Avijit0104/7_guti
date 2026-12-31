# Adding a kid to Sat Guti

Every kid is a MakeHuman head (face, hair, eyebrows) on the shared Quaternius body, with clothes painted for them.
All MakeHuman parts are CC0. About 10 minutes per kid.

1. **Face and hair.** In `tools/mh/build_heads.py` add the kid to the end of `KIDS` (girl `g=0` / boy `g=1`, skin, lips,
   eye colour, a few face-shape targets; keep `**SLIM` for slim faces), and one entry each to `HAIR` (MakeHuman hair:
   bob01, bob02, braid01, long01, ponytail01, short01-04, afro01), `HAIRX` and `BROW` (eyebrow001-012).
   Then run:
   `MH_DATA=<makehumancommunity/makehuman clone>/makehuman/data MH_ASSETS=<double_take>/public/models/makehuman python3 tools/mh/build_heads.py`
   The existing kids come out byte-for-byte the same.
2. **Look.** Add the kid to the end of `js/kids/cast.js` (same order as `KIDS`): body `girl`/`boy`, height `h`,
   `hairdo` (bob, pony, plaits 1 or 2, ribbon colour) and the `pieces` colours (the skirt/frock/kameez and trousers
   are drawn by the game from these).
3. **Clothes.** In `tools/mh/add_clothes.py` add the kid to `CAST_ORDER` and to `NEW`: pick a donor kid who wears the
   same kind of outfit (Munu/Lullu kurta, Titun frock, Kanu frock with jacket, Vombol tee and shorts, Suvo tee and knee
   shorts, Bisu shirt and shorts, Guddu shirt and trousers, Avijit jacket and jeans) and map each of the donor's cloth
   colours to the new kid's. Run `python3 tools/mh/add_clothes.py`.
4. **Game.** Raise `CHAR_COUNT` in `js/config.js`, add the name to `FALLBACK` in `js/cast.js` (any 0-15), use the kid
   in `BOTS` in `js/sim.js`, bump `HEADS_V` and `CLOTHES_V` in `js/kids/kids.js`.
5. Check: `for f in js/*.js js/kids/*.js; do node --check $f; done; node tools/simtest.js`, push, open the picker.
