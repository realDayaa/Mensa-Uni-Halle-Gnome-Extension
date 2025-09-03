# Mensa Uni Halle GNOME Extension

A GNOME Shell extension that displays today's mensa menu for University of Halle in the top panel.

<img width="471" height="346" alt="grafik" src="https://github.com/user-attachments/assets/c2ae7adc-48d1-47d1-81f9-a3cab682a425" />

## Features

### 🍽️ **Menu Display**

- Shows dish names with student prices
- Clean, readable format in the dropdown menu
- For allergy information and images, simply click on a menu item to open the detailed view in your browser

### 🏫 **Multiple Mensa Support**

- By default, all available mensas are selected. You can customize your selection in the preferences.
- Navigate between selected mensas using arrow buttons
- Supports all Studentenwerk Halle mensas:
  - Harzmensa
  - Weinbergmensa
  - Mensa Köthen
  - Mensa Bernburg
  - Mensa Neuwerk
  - Mensa Tulpe
  - Mensa Burg
  - Mensa Dessau
  - Mensa Franckesche Stiftungen
  - Mensa Merseburg
  - Heidemensa
  - Mensa Lohmannstraße

### 📅 **Date Navigation**

- Browse menus for different dates using arrow buttons
- Shows current date in German format
- Navigate backward and forward through days
- Default shows today's menu.

### ⚙️ **Configuration**

- Access preferences through GNOME Extensions app
- Toggle mensas on/off with switches
- Settings are saved and persist between sessions

## Installation

1. Clone or download this repository
2. Run the installation script:

```bash
chmod +x install.sh
./install.sh
```

3. Restart GNOME Shell:
   - **X11**: Press `Alt+F2`, type `r`, press Enter
   - **Wayland**: Log out and log back in
4. Enable the extension:

```bash
gnome-extensions enable mensa@dayaa.de
```

Or use the GNOME Extensions app to enable "Mensa Uni Halle".

## Usage

### Basic Usage

1. Click the restaurant icon in the top panel
2. View today's menu with prices
3. Click "Refresh Menu" to update

### Date Navigation

- Use the left/right arrows next to the date to browse different days
- The current selected date is displayed in the dropdown

### Mensa Selection

- Open GNOME Extensions app
- Click on "Mensa Uni Halle" settings
- Toggle the mensas you want to monitor
- If multiple mensas are selected, use the left/right arrows next to the mensa name to switch between them

### Navigation Controls

The dropdown menu shows:

```
← [Date] →          (Navigate dates)
← [Mensa Name] →    (Navigate mensas, if multiple selected)
─────────────────
Menu items...
```

## Technical Details

- **Data Source**: meine-mensa.de API
- **Update Frequency**: Manual refresh (click "Refresh Menu")
- **Price Display**: Shows student prices only (first price in the list)
- **Language**: German (menu items and interface)
- **Compatibility**: GNOME Shell 46+

## Development

The extension consists of:

- `extension.js` - Main extension logic
- `prefs.js` - Preferences window
- `metadata.json` - Extension metadata
- `schemas/` - GSettings schema for preferences
- `stylesheet.css` - Basic styling

### Settings Schema

- `selected-mensas`: Array of selected mensa IDs
- `current-mensa-index`: Currently active mensa index
- `date-offset`: Days offset from today (0=today, 1=tomorrow, etc.)

## Troubleshooting

### Extension not showing

- Check if it's enabled: `gnome-extensions list --enabled`
- Restart GNOME Shell
- Check logs: `journalctl -f -o cat /usr/bin/gnome-shell`

### No menu data

- Check internet connection
- Try refreshing the menu
- The mensa might be closed on the selected date

### Settings not working

- Make sure the schema is compiled correctly
- Restart GNOME Shell after installing

## License

GPL-2.0-or-later
