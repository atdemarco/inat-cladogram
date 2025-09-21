# iNaturalist Cladogram · Weekly

A static webapp that fetches **iNaturalist** observations for a selected **week** and renders a **cladogram**:

- Leaves are **Genus**
- **Node size** scales by the number of **distinct species** recorded under that genus (in the selected week)
- **Edge thickness** scales by the number of **immediate children** at each node (fan-out)

No build step required—just static files.

## Quick start

1. Create a new GitHub repo and add these files at the repo root.
2. Commit & push to `main`.
3. In **Settings → Pages**, set:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` / `/root`
4. Your app will be live at:  
   `https://<your-username>.github.io/<your-repo>/`

## Usage

- Choose **Week start date**.
- Optional filters:
  - **User** (`user_login`)
  - **Place ID** (`place_id`)
  - **Taxon ID** (`taxon_id`)
- Click **Load week**. Or try **Demo week** (Insecta in Washington, DC).

## Notes

- The app pages up to ~1000 observations (5 × 200). You can raise this in `app.js` (`max_pages`).
- iNat response objects sometimes omit full `ancestors`. This app uses what’s available to build the chain; missing levels are simply skipped.
- Edge thickness reflects the **number of immediate child nodes** at each source—so big fans look bolder.
- Styling is in `styles.css`; graph rendering is in `app.js` using D3's `cluster()` (cladogram).

## Customize

- Change ranks or leaf level: edit `RANKS` and `GENUS_LEAF_RANK` in `app.js`.
- Add default user/place/taxon: prefill the inputs in `index.html`.
- Want build tooling (React/Vite/Tailwind)? Start a Vite app and move `app.js` logic into a component, or ask ChatGPT for the React version.

## License

MIT
