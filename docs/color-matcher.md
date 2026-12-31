# Color Match

Public, phone-first page at `/color-match` that helps mix acrylic paint to match a color from a photo. No accounts, database or uploads: photos stay on the device.

## Decisions

- Acrylics, portioned as tiny brush dabs, on cards primed matte white (or a scrap primed the same way).
- Paints are learned from photos of the owner's own swatches.
- Every photo includes bare primer as the white reference.
- Native camera via a file input, which also works over plain HTTP on a local network.
- Data is kept in `localStorage` (`turtlejr.color-match.shelf.v1`).

## Steps

1. **Done:** photo or upload, tap to sample, white correction, saved paint shelf.
2. **Done:** pick a target color (photo with primer, or digital image) and get dab recipes.
3. **Done:** check a dried test dab and suggest additions only, or a fresh batch. The check in progress is saved (`turtlejr.color-match.check.v1`).
4. **Done:** shelf backup and restore (restore only adds paints), navigation link, phone layout.

All planned steps are built. Next: test with a real phone and real paint, then tune.

## Code

- `lib/color-match/color.ts`: sampling, white correction, warnings.
- `lib/color-match/shelf.ts`: saved paint validation.
- `lib/color-match/backup.ts`: backup file format and merge.
- `lib/color-match/spectrum.ts`: reflectance curve from a color (Burns' method), no dependency.
- `lib/color-match/mix.ts`: Kubelka-Munk mixing and recipe search (up to 3 paints, 8 dabs).
- `lib/color-match/difference.ts`: CIEDE2000.
- `lib/color-match/correct.ts`: advice from a photographed test dab.
- `lib/color-match/session.ts`: the saved check in progress.
- `app/color-match/`: page and components.
- `npm run check:color-match`: unit tests.

## Limits

- Paint strength is estimated from lightness, not measured. Recipes are untested against real paint.
- Digital target colors are scaled to the primer's brightness.
- Phone testing over the network needs `allowedDevOrigins` in `next.config.mjs` to match this computer's current IP.
- White correction fixes lighting brightness and cast only approximately; phone processing still varies between shots.
- Holographic or glossy areas cannot be matched reliably.
- The browser can clear saved paints; the backup file is the only copy elsewhere.
- Not yet tried on a real phone with real paint.
