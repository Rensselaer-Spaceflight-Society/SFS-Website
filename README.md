# SFS Website

This is the new main website for the club.

## Development

To run the development server:

```bash
npm install
npm run dev
```

The site will be available at `http://localhost:3000`.

## Building

```bash
npm run build
```

This exports the static site to `out/`, which is what gets uploaded. It leaves out files that are git-ignored until they are cleared for publishing (listed in `scripts/drop-unpublished.mjs`).
