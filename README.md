# SightSyncer

Apply custom War Thunder tank sights and their settings to any mix of nations, ranks and accounts at once.

**Open it: <https://furro404.github.io/SightSyncer/>**

The game saves a sight for one nation and one rank at a time. SightSyncer edits all of them in one step. It runs in your browser and uploads nothing.

It can also add sights from [WT Live](https://live.warthunder.com/feed/sights/). Click posts in the list or paste their links. The page contacts WT Live only when you open that list.

## Use

1. Close War Thunder. The game overwrites its settings files while it runs.
2. Drag the `Saves` folder onto the page.
3. Choose one or more sights. Edit the settings you want to change. The rest stay as they are.
4. Drag over the ranks to change.
5. Choose the accounts, check the summary and press Download ZIP.
6. Unzip it and move the numbered folders into the `Saves` folder. Merge the folders and overwrite `global.blk`, with "Apply to all" ticked. Do not replace the whole `Saves` folder, because the ZIP holds only the files that change.
7. Delete the ZIP and what is left of it. Then start the game.

The `Saves` folder is here:

- Windows: `%USERPROFILE%\Documents\My Games\WarThunder`
- Linux: `~/.config/WarThunder`
- Linux, Flatpak Steam: `~/.var/app/com.valvesoftware.Steam/.config/WarThunder`

The ZIP also holds a dated backup of each settings file, `global.blk.bak-...`. To undo a change, close the game, delete `global.blk` and rename the backup to `global.blk`.

## Why the Saves folder and not UserSights

`UserSights` holds only the sight files. The choice of sight and the colors are in `Saves/<account>/production/global.blk`, in the `tankSightSettings` block. A name like `country_usa_1` covers all tanks of that nation and rank. A tank name covers one tank, and that tank then ignores the setup for its rank. With a sight **Set in game**, such a tank gets a copy of the whole setup of its rank, so it looks the same.

## One or several sights

Settings belong to a rank, not to a sight, so they apply to every sight you use on that rank.

A rank can show only one sight at a time. The preview marks the one that is **Set in game**: it is on the chosen ranks when the game starts. With several sights selected, press that button under another one to use it instead. The rest are copied and ready to pick in game. Press the marked button again to change only the settings and leave every sight as it is.

## Notes

- If two accounts have different sights with the same name, the second is listed as `name_2`. No sight file is ever overwritten.
- A settings file with lines that SightSyncer does not know is left alone.
- The preview is approximate. The range marks depend on the gun and the shell.
- Tanks newer than `js/data.js` are not recognized. Their own setups are changed only if you select every rank.
- The game syncs these settings with its server. In a test, it kept the edited file and uploaded it after login.

## Languages

The page is in 21 languages and follows the language of your browser. The texts are in `text/<code>.json`. Nation names, built-in sight names and some setting values use the wording of the game. English fills any gap, so a correction to one file is enough.

## Develop

There is no build step and there are no dependencies.

```
npm start   # serve the page on http://localhost:8000
npm test    # needs Node 20 or later
```

SightSyncer is not affiliated with Gaijin Entertainment.
