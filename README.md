# SightSyncer

Apply custom War Thunder tank sights and their settings to any mix of nations, ranks and accounts at once.

**Open it: <https://furro404.github.io/SightSyncer/>**

The game saves a sight for one nation and one rank at a time. SightSyncer edits all of them in one step. It runs in your browser and uploads nothing.

## Use

1. Close War Thunder. The game overwrites its settings files while it runs.
2. Drag the `Saves` folder onto the page.
   - Windows: `%USERPROFILE%\Documents\My Games\WarThunder`
   - Linux: `~/.config/WarThunder`
   - Linux, Flatpak Steam: `~/.var/app/com.valvesoftware.Steam/.config/WarThunder`
3. To add new sights, drop the `.blk` or `.zip` files too.
4. Choose a sight, or keep the current ones. Tick the settings to write, such as the four reticle colors.
5. Choose the nations, ranks and accounts.
6. Save.
   - **Download ZIP** works in every browser. Extract it into the `Saves` folder and replace the files.
   - **Save to folder** writes the files directly. It appears in Chrome and Edge when the browser allows access to the folder.

Both ways keep a dated backup, `global.blk.bak-...`, next to each settings file. To undo a change, close the game and rename the backup to `global.blk`.

## Why the Saves folder and not UserSights

`UserSights` holds only the sight files. The choice of sight and the colors are in `Saves/<account>/production/global.blk`, in the `tankSightSettings` block. A name like `country_usa_1` covers all tanks of that nation and rank. A tank name covers one tank, and that tank then ignores the setup for its rank.

## Notes

- The preview is approximate. The range marks depend on the gun and the shell.
- Tanks newer than `js/data.js` are not recognized. Their own setups are left alone.
- The game syncs these settings with its server. In a test, it kept the edited file and uploaded it after login.

## Develop

There is no build step and there are no dependencies.

```
npm start   # serve the page on http://localhost:8000
npm test    # needs Node 20 or later
```

SightSyncer is not affiliated with Gaijin Entertainment.
