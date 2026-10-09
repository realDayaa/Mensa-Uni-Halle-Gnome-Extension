/* prefs.js
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

import Adw from "gi://Adw";
import Gtk from "gi://Gtk";

import {
	ExtensionPreferences,
	gettext as _,
} from "resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js";

const MENSAS = [
	{ id: "3", name: "Harzmensa" },
	{ id: "5", name: "Weinbergmensa" },
	{ id: "7", name: "Mensa Köthen" },
	{ id: "8", name: "Mensa Bernburg" },
	{ id: "9", name: "Mensa Neuwerk" },
	{ id: "10", name: "Mensa Tulpe" },
	{ id: "12", name: "Mensa Burg" },
	{ id: "13", name: "Mensa Dessau" },
	{ id: "14", name: "Mensa Franckesche Stiftungen" },
	{ id: "16", name: "Mensa Merseburg" },
	{ id: "17", name: "Heidemensa" },
	{ id: "22", name: "Mensa Lohmannstraße" },
];

export default class MensaPreferences extends ExtensionPreferences {
	fillPreferencesWindow(window) {
		const settings = this.getSettings();

		// Create a preferences page
		const page = new Adw.PreferencesPage({
			title: _("Mensenauswahl"),
			icon_name: "restaurant-symbolic",
		});

		window.add(page);

		// Price category shown in the menu (order matches the enum in the schema)
		const priceGroup = new Adw.PreferencesGroup({
			title: _("Preise"),
		});

		page.add(priceGroup);

		const priceRow = new Adw.ComboRow({
			title: _("Preiskategorie"),
			subtitle: _("Welcher Preis bei den Gerichten angezeigt wird"),
			model: Gtk.StringList.new([
				_("Studierende"),
				_("Mitarbeitende"),
				_("Gäste"),
			]),
			selected: settings.get_enum("price-category"),
		});

		priceRow.connect("notify::selected", () => {
			settings.set_enum("price-category", priceRow.selected);
		});

		priceGroup.add(priceRow);

		// Create a preferences group for mensa selection
		const group = new Adw.PreferencesGroup({
			title: _("Select Mensas"),
			description: _("Wähle aus, welche Mensen in der Übersicht angezeigt werden sollen!"),
		});

		page.add(group);

		// Get currently selected mensas
		const selectedMensas = settings.get_strv("selected-mensas");

		// Add a switch for each mensa
		for (const mensa of MENSAS) {
			const row = new Adw.ActionRow({
				title: mensa.name
			});

			const toggle = new Gtk.Switch({
				active: selectedMensas.includes(mensa.id),
				valign: Gtk.Align.CENTER,
			});

			toggle.connect("notify::active", () => {
				let currentSelection = settings.get_strv("selected-mensas");

				if (toggle.active) {
					if (!currentSelection.includes(mensa.id)) {
						currentSelection.push(mensa.id);
					}
				} else {
					currentSelection = currentSelection.filter((id) => id !== mensa.id);
				}

				settings.set_strv("selected-mensas", currentSelection);
			});

			row.add_suffix(toggle);
			group.add(row);
		}
	}
}
