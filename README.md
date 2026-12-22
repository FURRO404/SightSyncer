# SightSyncer

Apply custom War Thunder tank sights and their settings to any mix of nations, ranks and accounts at once.

**Open it: <https://furro404.github.io/SightSyncer/>**

The game saves a sight for one nation and one rank at a time. SightSyncer edits all of them in one step. It runs in your browser and uploads nothing.

## Use

1. Close War Thunder. The game overwrites its settings files while it runs.
2. Load your accounts.
   - **Chrome or Edge:** drag the `Saves` folder onto the page.
   - **Firefox and other browsers:** run the helper, then press Connect. If the browser asks to let the site reach apps on this device, allow it. These browsers do not let a page save into a folder.
     ```
     curl -fsSLO https://furro404.github.io/SightSyncer/helper.py && python3 helper.py
     ```
3. To add new sights, drop the `.blk` or `.zip` files too.
4. Choose a sight or several. Edit the settings you want to change. The rest stay as they are.
5. Drag over the ranks that get each sight. A rank can hold one sight.
6. Choose the accounts, check the summary and press Apply.

The `Saves` folder is here:

- Windows: `%USERPROFILE%\Documents\My Games\WarThunder`
- Linux: `~/.config/WarThunder`
- Linux, Flatpak Steam: `~/.var/app/com.valvesoftware.Steam/.config/WarThunder`

Each settings file gets a dated backup next to it, `global.blk.bak-...`. To undo a change, close the game and rename the backup to `global.blk`.

Without the helper, or if Chrome refuses access to the folder, use Download ZIP. Extract it into the `Saves` folder and replace the files.

## The helper

`helper.py` is one Python 3 file with no dependencies. It listens only on `127.0.0.1` and answers only the SightSyncer page. It can write only `global.blk` files that already exist and new sight files. It refuses to write while War Thunder runs, so Apply waits until the game is closed.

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
